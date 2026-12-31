import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { slateStatus } from '../utils/injuryBadges'
import { useTeamMinutesMutation } from '../store/api/fantasyApi'
import type { PlayerMatchup, Projection } from '../types/api'
import { usePersistedState } from './usePersistedState'

/** A significant player of one team (15+ default minutes): his absence moves his teammates' minutes. */
export interface LineupPlayer {
  name: string
  /** Taken as playing tonight, after the visitor's own changes. */
  plays: boolean
  /** What the injury report says: Out, Doubtful or Suspended count as not playing. */
  reportedPlays: boolean
  status: string | null
  /** Where the status comes from: the NBA report, or ESPN when his team has none today. */
  source: 'report' | 'espn' | null
  /** ESPN's expected return day, when the slate has one. */
  returnDate?: string | null
  /** His plain default minutes when he plays. */
  minutes: number
}

export interface TeamLineup {
  team: string
  players: LineupPlayer[]
  /** The visitor changed who plays, away from the injury report. */
  edited: boolean
  pending: boolean
  failed: boolean
}

/** A change applies to every player of the team, or only to the player whose row it was made from. */
export type LineupScope = 'team' | 'player'

/** The order of the teammates: most minutes first, or least likely to play first. */
export type LineupSort = 'minutes' | 'status'
export const LINEUP_SORTS: { value: LineupSort; label: string }[] = [
  { value: 'minutes', label: 'Minutes' },
  { value: 'status', label: 'Injury status' },
]

/** One what-if the visitor made, as the page lists them: who he took out and who he put back. */
export interface LineupChange {
  key: string
  team: string
  /** Set when the change is for this player's projection only. */
  player: string | null
  out: string[]
  plays: string[]
}

interface Override {
  team: string
  /** The one player this what-if is for; null: the whole team. */
  player: string | null
  /** The injury report and game `out` and `projections` are for. On another
   *  game day, or after a new report, the change is asked again for that one. */
  basis: string
  /** Everyone taken as out, replacing the report. */
  out: string[]
  /** What the visitor chose, per player (true: plays). It holds from day to
   *  day whatever each day's report says, so a later change never undoes it. */
  choice: Record<string, boolean>
  projections: Record<string, Projection> | null
  pending: boolean
}

const keyOf = (team: string, player: string | null) => (player === null ? team : `${team}|${player}`)
const sameNames = (a: string[], b: string[]) => a.length === b.length && a.every((n) => b.includes(n))
/** Who is out once the visitor's choices are put over `base` (the report, or the team's what-if). */
const withChoice = (base: string[], choice: Record<string, boolean>) => [
  ...base.filter((n) => choice[n] !== true),
  ...Object.keys(choice).filter((n) => choice[n] === false && !base.includes(n)),
]

const STATUS_ORDER = ['Out', 'Suspended', 'Doubtful', 'Questionable', 'Day-To-Day', 'Probable']
/** Any other status ("Back 12/27") comes after the known ones, and no status last. */
const statusRank = (status: string | null) => {
  if (!status) return STATUS_ORDER.length + 1
  const rank = STATUS_ORDER.indexOf(status)
  return rank < 0 ? STATUS_ORDER.length : rank
}
const byStatus = (a: LineupPlayer, b: LineupPlayer) => statusRank(a.status) - statusRank(b.status)
/** Each order breaks its ties by the other one. Minutes tie as the list shows them: whole. */
const COMPARE: Record<LineupSort, (a: LineupPlayer, b: LineupPlayer) => number> = {
  minutes: (a, b) => Math.round(b.minutes) - Math.round(a.minutes) || byStatus(a, b) || b.minutes - a.minutes,
  status: (a, b) => byStatus(a, b) || b.minutes - a.minutes,
}

/**
 * Who plays tonight, per NBA team, on the Projections page. The server takes
 * Out and Doubtful on the injury report as not playing and moves the
 * teammates' default minutes; here the visitor can say otherwise for any
 * significant player (he will play after all, or what if he does not) and go
 * back to the report. Nothing is saved: it is this visit's what-if, and it
 * stays through the visit: on another game day, or after a new injury report,
 * the same change is asked again for that game, until the visitor removes it.
 *
 * A change is for the whole team (every row of the team follows it) or for one
 * player only (`scope`): a player's own what-if starts from the team's and
 * wins over it on his row.
 *
 * `rows` are the page's matchups with the what-if projections put in.
 * `onStale` is called when the server says the slate moved on to another game
 * (a page left open overnight), so the page can load the slate again.
 */
export function useLineups(matchups: PlayerMatchup[], enabled: boolean, onStale?: () => void) {
  const [saved, setOverrides] = useState<Record<string, Override>>({})
  /** What-ifs whose last request failed: the change was undone, so pressing again sends it again. */
  const [failures, setFailures] = useState<Record<string, true>>({})
  const [scope, setScope] = usePersistedState<LineupScope>('projections.lineupScope', 'team')
  const [sort, setSort] = usePersistedState<LineupSort>('projections.lineupSort', 'minutes')
  const [teamMinutes] = useTeamMinutesMutation()
  const latest = useRef<Record<string, number>>({})
  /** Per what-if: the last one the server answered, to go back to when a request fails. */
  const confirmed = useRef<Record<string, Override>>({})
  /** Per what-if: the game it could not be asked for, so it is not asked for that one forever. */
  const stuck = useRef<Record<string, string>>({})

  const basis = useMemo(() => {
    const byTeam: Record<string, string> = {}
    for (const m of matchups) {
      byTeam[m.pro_team] ??= `${m.game_date}|${m.opponent}`
      if (m.projection?.counted_out) byTeam[m.pro_team] += `|${m.player_name}`
    }
    return byTeam
  }, [matchups])
  const overrides = useMemo(
    () => Object.fromEntries(Object.entries(saved).filter(([, o]) => o.basis === basis[o.team])),
    [saved, basis],
  )

  /** Per team: everyone the injury report counts out, significant or not. */
  const reportedOut = useMemo(() => {
    const byTeam: Record<string, string[]> = {}
    for (const m of matchups) if (m.projection?.counted_out) (byTeam[m.pro_team] ??= []).push(m.player_name)
    return byTeam
  }, [matchups])

  const rows = useMemo(() => {
    if (!enabled) return matchups
    return matchups.map((m) => {
      const projection = overrides[keyOf(m.pro_team, m.player_name)]?.projections?.[m.player_name]
        ?? overrides[m.pro_team]?.projections?.[m.player_name]
      return projection ? { ...m, projection } : m
    })
  }, [matchups, overrides, enabled])

  /** Per team: its significant players as the injury report has them. */
  const lineups = useMemo(() => {
    const byTeam = new Map<string, TeamLineup>()
    if (!enabled) return byTeam
    for (const m of matchups) {
      const p = m.projection
      if (!p?.significant) continue
      const lineup = byTeam.get(m.pro_team) ?? { team: m.pro_team, players: [], edited: false, pending: false, failed: false }
      byTeam.set(m.pro_team, lineup)
      lineup.players.push({
        name: m.player_name,
        plays: !p.counted_out,
        reportedPlays: !p.counted_out,
        status: slateStatus(m),
        source: m.injury_source ?? null,
        returnDate: m.injury_return ?? null,
        minutes: p.base_minutes ?? p.default_minutes,
      })
    }
    return byTeam
  }, [matchups, enabled])

  /** The lineup the dialog opened from `player`'s row shows and changes, in the current scope and order. */
  const dialog = useCallback((team: string, player: string): TeamLineup | undefined => {
    const reported = lineups.get(team)
    if (!reported) return undefined
    const key = keyOf(team, scope === 'player' ? player : null)
    const mine = overrides[key]
    const asked = mine ?? overrides[team]
    return {
      team,
      // The list is about his teammates: he is not ruled out from his own row.
      players: reported.players
        .filter((p) => p.name !== player)
        // While a change is on its way the switch already shows what was asked.
        .map((p) => (asked ? { ...p, plays: !asked.out.includes(p.name) } : p))
        .sort(COMPARE[sort] ?? COMPARE.minutes),
      edited: !!mine && !sameNames(mine.out, (mine.player !== null ? overrides[team]?.out : undefined) ?? reportedOut[team] ?? []),
      pending: !!mine?.pending, failed: key in failures,
    }
  }, [lineups, overrides, reportedOut, failures, scope, sort])

  const put = useCallback((key: string, override: Override | undefined) => {
    setOverrides((o) => {
      const rest = { ...o }
      if (override) rest[key] = override
      else delete rest[key]
      return rest
    })
  }, [])
  const setFailed = useCallback((key: string, failed: boolean) => {
    setFailures((f) => {
      if (failed === key in f) return f
      const rest = { ...f }
      if (failed) rest[key] = true
      else delete rest[key]
      return rest
    })
  }, [])

  /** Forget one what-if (also one whose request is still on its way). */
  const drop = useCallback((key: string) => {
    latest.current[key] = (latest.current[key] ?? 0) + 1
    delete confirmed.current[key]
    delete stuck.current[key]
    put(key, undefined)
    setFailed(key, false)
  }, [put, setFailed])

  const send = useCallback(async (key: string, asked: Override, gameDate: string | null) => {
    const turn = (latest.current[key] ?? 0) + 1
    latest.current[key] = turn
    const current = () => latest.current[key] === turn
    put(key, asked)
    setFailed(key, false)
    try {
      const players = await teamMinutes({ team: asked.team, out: asked.out, game_date: gameDate }).unwrap()
      if (!current()) return
      const projections = Object.fromEntries(
        players.filter((p) => asked.player === null || p.player_name === asked.player).map((p) => [p.player_name, p.projection]),
      )
      put(key, confirmed.current[key] = { ...asked, projections, pending: false })
    } catch (error) {
      if (!current()) return
      // Back to the last what-if the server answered (or none), so the page never lists a
      // change the minutes do not follow, and pressing again asks again. One answered for
      // another game is kept for that game: a request failing here does not lose it there.
      const back = confirmed.current[key]
      if (back && back.basis !== asked.basis) stuck.current[key] = asked.basis
      put(key, back)
      if ((error as { status?: number }).status === 409) onStale?.()   // the slate moved on to another game
      else setFailed(key, true)
    }
  }, [teamMinutes, put, setFailed, onStale])

  /** Back to what the change started from: the injury report, or the team's what-if for a player's own. */
  const reset = useCallback(
    (team: string, player: string) => drop(keyOf(team, scope === 'player' ? player : null)),
    [drop, scope],
  )

  const resetAll = useCallback(() => {
    for (const key of Object.keys(saved)) latest.current[key] = (latest.current[key] ?? 0) + 1
    confirmed.current = {}
    stuck.current = {}
    setOverrides({})
    setFailures({})
  }, [saved])

  /** `player` is whose row the dialog was opened from; `name` is the teammate switched. */
  const setPlays = useCallback((team: string, player: string, name: string, plays: boolean) => {
    const only = scope === 'player' ? player : null
    const key = keyOf(team, only)
    // Every teammate taken as out, significant or not, with this one changed.
    const reported = reportedOut[team] ?? []
    const start = only === null ? reported : overrides[team]?.out ?? reported
    const before = saved[key]
    const choice = { ...before?.choice }
    // Switching him back to where this game starts from is taking the choice back.
    if (plays === !start.includes(name)) delete choice[name]
    else choice[name] = plays
    if (Object.keys(choice).length === 0) {
      drop(key)   // nothing of his own left: the slate's numbers, or the team's what-if
      return
    }
    const asked = {
      team, player: only, basis: basis[team], out: withChoice(start, choice), choice,
      projections: overrides[key]?.projections ?? null, pending: true,
    }
    void send(key, asked, matchups.find((m) => m.pro_team === team)?.game_date ?? null)
  }, [matchups, saved, overrides, reportedOut, basis, scope, drop, send])

  // A change made for another game day, or before the latest injury report,
  // is asked again for the game the page shows now.
  useEffect(() => {
    if (!enabled) return
    for (const [key, o] of Object.entries(saved)) {
      const now = basis[o.team]
      if (now === undefined || now === o.basis) continue
      if (stuck.current[key] === now) continue
      const reported = reportedOut[o.team] ?? []
      const team = o.player !== null ? saved[o.team] : undefined
      const out = withChoice(team ? withChoice(reported, team.choice) : reported, o.choice)
      const gameDate = matchups.find((m) => m.pro_team === o.team)?.game_date ?? null
      // After this render, not within it: the request starts by marking the change as pending.
      queueMicrotask(() => { void send(key, { ...o, basis: now, out, projections: null, pending: true }, gameDate) })
    }
  }, [saved, basis, reportedOut, matchups, enabled, send, failures])

  /** Every what-if in force, against the injury report: what the page lists above the table. */
  const changes = useMemo((): LineupChange[] => (enabled ? Object.entries(overrides) : []).map(([key, o]) => {
    // A player's own what-if starts from his team's, so it is told against that.
    const reported = (o.player !== null ? overrides[o.team]?.out : undefined) ?? reportedOut[o.team] ?? []
    return {
      key, team: o.team, player: o.player,
      out: o.out.filter((n) => !reported.includes(n)),
      plays: reported.filter((n) => !o.out.includes(n)),
    }
  // A team's own change first, then its players', so a long list reads team by team.
  }).filter((c) => c.out.length + c.plays.length > 0).sort((a, b) => a.team.localeCompare(b.team) || Number(a.player !== null) - Number(b.player !== null)
    || (a.player ?? '').localeCompare(b.player ?? '')), [overrides, reportedOut, enabled])

  /** The row's projection follows a what-if: the team's, or the player's own. */
  const edited = useCallback(
    (team: string, player: string) => changes.some((c) => c.team === team && (c.player === null || c.player === player)),
    [changes],
  )

  /** Changes made for another game that could not be asked for the one shown: kept for theirs. */
  const stalled = useMemo(
    () => (enabled ? Object.entries(saved) : [])
      .filter(([key, o]) => key in failures && basis[o.team] !== undefined && o.basis !== basis[o.team]).map(([key]) => key),
    [saved, failures, basis, enabled],
  )
  const retry = useCallback(() => {
    for (const key of stalled) delete stuck.current[key]
    setFailures((f) => Object.fromEntries(Object.entries(f).filter(([key]) => !stalled.includes(key))))
  }, [stalled])

  /** Players the visitor switched to playing for the whole team: shown even where Out is hidden. */
  const switchedOn = useMemo(
    () => new Set(changes.filter((c) => c.player === null).flatMap((c) => c.plays)),
    [changes],
  )

  return { rows, lineups, dialog, edited, scope, setScope, sort, setSort, setPlays, reset, resetAll, drop, changes, switchedOn, stalled, retry }
}

export type Lineups = ReturnType<typeof useLineups>

/** The row's own lamp: significant teammates who do not play tonight. */
export function outTeammates(matchup: PlayerMatchup): string[] {
  return matchup.projection?.out_teammates ?? []
}

/** Who a what-if applies to, in words: "All of GSW" or "Only Brandin Podziemski (GSW)". */
export function changeScope(change: LineupChange): string {
  return change.player ? `Only ${change.player} (${change.team})` : `All of ${change.team}`
}

/** What a what-if changed against the injury report, in words: "Curry out, Butler plays". */
export function changeText(change: LineupChange): string {
  return [...change.out.map((n) => `${n} out`), ...change.plays.map((n) => `${n} plays`)].join(', ')
}
