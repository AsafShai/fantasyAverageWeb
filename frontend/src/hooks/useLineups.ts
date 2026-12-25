import { useCallback, useMemo, useRef, useState } from 'react'
import { useTeamMinutesMutation } from '../store/api/fantasyApi'
import type { PlayerMatchup, Projection } from '../types/api'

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

interface Override {
  /** The injury report and game the change was made on: a later report, or the
   *  next slate, is not what the visitor edited, so the change is dropped. */
  basis: string
  out: string[]
  projections: Record<string, Projection> | null
  pending: boolean
  failed: boolean
}

/**
 * Who plays tonight, per NBA team, on the Projections page. The server takes
 * Out and Doubtful on the injury report as not playing and moves the
 * teammates' default minutes; here the visitor can say otherwise for any
 * significant player (he will play after all, or what if he does not) and go
 * back to the report. Nothing is saved: it is this visit's what-if.
 *
 * `rows` are the page's matchups with the what-if projections put in.
 * `onStale` is called when the server says the slate moved on to another game
 * (a page left open overnight), so the page can load the slate again.
 */
export function useLineups(matchups: PlayerMatchup[], enabled: boolean, onStale?: () => void) {
  const [saved, setOverrides] = useState<Record<string, Override>>({})
  const [teamMinutes] = useTeamMinutesMutation()
  const latest = useRef<Record<string, number>>({})

  const basis = useMemo(() => {
    const byTeam: Record<string, string> = {}
    for (const m of matchups) {
      byTeam[m.pro_team] ??= `${m.game_date}|${m.opponent}`
      if (m.projection?.counted_out) byTeam[m.pro_team] += `|${m.player_name}`
    }
    return byTeam
  }, [matchups])
  const overrides = useMemo(
    () => Object.fromEntries(Object.entries(saved).filter(([team, o]) => o.basis === basis[team])),
    [saved, basis],
  )

  const rows = useMemo(() => {
    if (!enabled) return matchups
    return matchups.map((m) => {
      const projection = overrides[m.pro_team]?.projections?.[m.player_name]
      return projection ? { ...m, projection } : m
    })
  }, [matchups, overrides, enabled])

  const lineups = useMemo(() => {
    const byTeam = new Map<string, TeamLineup>()
    if (!enabled) return byTeam
    const reported = new Map(matchups.map((m) => [m.player_name, m.projection]))
    for (const m of rows) {
      const p = m.projection
      if (!p?.significant) continue
      // While a change is on its way the switch already shows what was asked.
      const asked = overrides[m.pro_team]
      const lineup = byTeam.get(m.pro_team) ?? {
        team: m.pro_team, players: [], edited: !!asked, pending: !!asked?.pending, failed: !!asked?.failed,
      }
      byTeam.set(m.pro_team, lineup)
      lineup.players.push({
        name: m.player_name,
        plays: asked ? !asked.out.includes(m.player_name) : !p.counted_out,
        reportedPlays: !reported.get(m.player_name)?.counted_out,
        status: m.injury_status ?? null,
        source: m.injury_source ?? null,
        minutes: p.base_minutes ?? p.default_minutes,
      })
    }
    for (const lineup of byTeam.values()) lineup.players.sort((a, b) => b.minutes - a.minutes)
    return byTeam
  }, [rows, matchups, overrides, enabled])

  const reset = useCallback((team: string) => {
    latest.current[team] = (latest.current[team] ?? 0) + 1
    setOverrides((o) => {
      const rest = { ...o }
      delete rest[team]
      return rest
    })
  }, [])

  const send = useCallback(async (team: string, out: string[], gameDate: string | null) => {
    const turn = (latest.current[team] ?? 0) + 1
    latest.current[team] = turn
    const current = () => latest.current[team] === turn
    try {
      const players = await teamMinutes({ team, out, game_date: gameDate }).unwrap()
      if (!current()) return
      const projections = Object.fromEntries(players.map((p) => [p.player_name, p.projection]))
      setOverrides((o) => (team in o ? { ...o, [team]: { ...o[team], out, projections, pending: false, failed: false } } : o))
    } catch (error) {
      if (!current()) return
      if ((error as { status?: number }).status === 409) {
        // The slate moved on: this what-if was for a game that is over.
        reset(team)
        onStale?.()
        return
      }
      setOverrides((o) => (team in o ? { ...o, [team]: { ...o[team], pending: false, failed: true } } : o))
    }
  }, [teamMinutes, reset, onStale])

  const setPlays = useCallback((team: string, name: string, plays: boolean) => {
    // Every teammate taken as out, significant or not, with this one changed.
    const reported = matchups.filter((m) => m.pro_team === team && m.projection?.counted_out).map((m) => m.player_name)
    const out = new Set(overrides[team]?.out ?? reported)
    if (plays) out.delete(name)
    else out.add(name)
    if (out.size === reported.length && reported.every((n) => out.has(n))) {
      reset(team)   // back on the injury report: the slate's own numbers
      return
    }
    const list = [...out]
    setOverrides((o) => ({
      ...o, [team]: { basis: basis[team], out: list, projections: overrides[team]?.projections ?? null, pending: true, failed: false },
    }))
    void send(team, list, matchups.find((m) => m.pro_team === team)?.game_date ?? null)
  }, [matchups, overrides, basis, reset, send])

  /** Players the visitor switched to playing: shown even where Out is hidden. */
  const switchedOn = useMemo(() => {
    const names = new Set<string>()
    for (const lineup of lineups.values()) {
      for (const p of lineup.players) if (p.plays && !p.reportedPlays) names.add(p.name)
    }
    return names
  }, [lineups])

  return { rows, lineups, setPlays, reset, switchedOn }
}

export type Lineups = ReturnType<typeof useLineups>

/** The row's own lamp: significant teammates who do not play tonight. */
export function outTeammates(matchup: PlayerMatchup): string[] {
  return matchup.projection?.out_teammates ?? []
}
