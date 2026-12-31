import { useMemo, type CSSProperties } from 'react'
import { explainGameLine, gameAsPlayer } from '../components/boxScores/slateValues'
import { fantasyProTeam } from '../components/boxScores/proTeam'
import type { ZScoreSource } from '../components/boxScores/ZScoreBreakdown'
import {
  useGetAllPlayersQuery, useGetBoxScoreboardQuery, useGetBoxSlateValuesQuery, useGetMatchupsTodayQuery, useGetUpcomingDatesQuery,
} from '../store/api/fantasyApi'
import type { PaginatedPlayers, Player, PlayerMatchup, RosterDay, RosterDayPlayer } from '../types/api'
import type { InjuryBadgeInfo } from '../types/injury'
import { injuryBadgeFor } from '../utils/injuryBadges'
import {
  buildPerGameValueRanksByPlayerId, categoryZAgainstPool, DEFAULT_CATEGORIES, seasonReferencePool, type ScoreExplanation,
} from '../utils/playerRankings'
import {
  gameLabel, isBench, liveRosterMoment, rosterDayBoxHref, rosterDayCanFilterPlayed, rosterDayMatchup, rosterDayPlayerPlayed, starterTotals,
} from '../utils/rosterDay'
import { explainRosterDayTotals, rosterDayHasLine, rosterDayLineStats, rosterDayPlayerZ, rosterDayTotalsZ } from '../utils/rosterDayZ'
import { addDays, formatSlateDate, isBackToBackGameDay, weekScheduleDays } from '../utils/slateWindow'
import { orderCategories } from '../utils/statOrder'
import {
  heatStyles, lineupRows, nightCells, nightValue, periodValue, playerPeriodCells, sortBoard, teamPeriodCells, weightedZ,
  type SlotRow, type StatCells, type StatKey, STAT_KEYS,
} from '../utils/teamBoard'
import { rosterTotals, rosterUsage } from '../utils/teamRoster'
import { buildTeamRosterStatMeta, playerUsgPct, rosterStatHeatEligible, rosterStatHeatStyle } from '../utils/teamRosterStatMeta'
import { gameOn, gamesBetween, nextGameAfter, rosterNightCount, versus, type NbaGames } from '../utils/teamNights'
import { liveMoment } from '../utils/live'
import { useFollowedWeights } from './useCategoryWeights'
import { useInjuries } from './useInjuryBadges'
import { useIsDarkTheme } from './useIsDarkTheme'
import type { TeamDetailPage } from './useTeamDetailPage'

export interface BoardPlayer {
  id: number | null
  name: string
  positions: string[]
  /** His NBA team that day. */
  team: string
  injury: InjuryBadgeInfo | null
  move: 'Added' | 'Dropped' | null
}

export interface BoardGame {
  opponent: string
  /** "vs BOS" or "@ BOS". */
  title: string
  b2b: boolean
  /** "W 112–104" when it is over, "78–71" while it is on, the tip time before. */
  result: string
  /** "Q3 4:12" while it is on. */
  clock: string | null
  /** The game's box score. */
  href: string | null
}

export interface BoardRow {
  key: string
  slot: string
  bench: boolean
  /** Null: an empty lineup slot. */
  player: BoardPlayer | null
  cells: StatCells | null
  heat: Partial<Record<StatKey, CSSProperties>>
  z: number | null
  explain: (() => ScoreExplanation | null) | null
  /** His game is on: the numbers are so far, and the heatmap waits for the end. */
  live: boolean
  /** He is on the floor right now. */
  onCourt: boolean
  game: BoardGame | null
  /** Instead of numbers: "Did not play". */
  note: string | null
  /** After "No game": "Wed vs NOP". */
  next: string | null
  /** His game that night is still to come. */
  soon: boolean
  /** He is ruled out of that game. */
  out: boolean
  matchup: PlayerMatchup | null
  ranks: { last_15: number | null; season: number | null }
  rank: number | null
  gp: number
  /** Games in the schedule's days. */
  games: number
  counted: boolean
  value: (key: string) => number | null
}

export interface BoardHead {
  title: string
  note: string
  cells: StatCells | null
  z: number | null
  explain: (() => ScoreExplanation | null) | null
  live: boolean
  gp: number | null
}

const EMPTY_ROW = {
  player: null, cells: null, heat: {}, z: null, explain: null, live: false, game: null, note: null, next: null, soon: false, out: false,
  onCourt: false, matchup: null, ranks: { last_15: null, season: null }, rank: null, gp: 0, games: 0, counted: true, value: () => null,
} satisfies Partial<BoardRow>

const ALL_PLAYERS = { page: 1, limit: 1200 } as const
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function zSource(data: PaginatedPlayers | undefined, weights: ZScoreSource['weights']): ZScoreSource | undefined {
  if (!data?.players.length) return undefined
  const categories = data.categories?.length ? data.categories : DEFAULT_CATEGORIES
  const reverseCategories = data.reverse_categories ?? []
  const pool = seasonReferencePool(data.players, categories, new Set(reverseCategories))
  return pool.length > 0 ? { pool, categories, reverseCategories, weights } : undefined
}

function valueRanks(data: PaginatedPlayers | undefined, weights: ZScoreSource['weights']) {
  if (!data) return new Map<number, { rank: number }>()
  const categories = data.categories?.length ? data.categories : DEFAULT_CATEGORIES
  return buildPerGameValueRanksByPlayerId(data.players, categories, new Set(data.reverse_categories ?? []), weights)
}

const tipTime = (iso: string) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

/** Ruled out for a night: listed out, and not expected back by then. */
function ruledOut(injury: InjuryBadgeInfo | null, date: string): boolean {
  if (injury?.status !== 'Out' && injury?.status !== 'Suspended') return false
  return !injury.return_date || injury.return_date > date
}

function nightGame(player: RosterDayPlayer, date: string, games: NbaGames, hidden: boolean): BoardGame | null {
  if (!player.opponent) return null
  const scheduled = gameOn(games, player.pro_team, date)
  const home = player.is_home ?? (scheduled?.opponent === player.opponent ? scheduled.home : null)
  const title = home === null ? player.opponent : versus({ opponent: player.opponent, home })
  const game = player.game
  const live = game?.status === 'live'
  let result = ''
  if (game && (!hidden || game.status === 'scheduled')) {
    // While it is on the clock has a line of its own.
    const score = game.team_score != null && game.opp_score != null ? `${game.team_score}–${game.opp_score}` : ''
    result = live ? score : gameLabel(game)
  }
  return {
    opponent: player.opponent,
    title,
    b2b: isBackToBackGameDay(games, player.pro_team, date),
    result,
    clock: live && !hidden ? game.detail || 'Live' : null,
    href: rosterDayBoxHref(date, player.game_id),
  }
}

/** Why a player has no numbers that night. */
function nightNote(player: RosterDayPlayer, hidden: boolean): string {
  if (player.status === 'no_game' || !player.opponent) return 'No game'
  if (hidden) return 'Hidden'
  if (player.on_court) return 'No stats yet'
  return player.status === 'live' ? 'Not in yet' : 'Did not play'
}

/** The players table of the Team page: its rows, the team's line in the heading, and the days to the right. */
export function useTeamBoard(t: TeamDetailPage) {
  const { team, view, night, rosterDay, games, noSpoilers, isTonight, today, tonight, showAverages, heatmap, sort } = t
  const dark = useIsDarkTheme()
  const weights = useFollowedWeights()
  const nightView = view === 'night'
  const ahead = view === 'ahead'
  const period = view === 'period'
  const nightLines = nightView && !noSpoilers && !!rosterDay?.players.some(rosterDayHasLine)

  // ── what each view needs from the server ──
  const seasonList = useGetAllPlayersQuery({ ...ALL_PLAYERS, time_period: 'season' }, { skip: !nightLines && !ahead }).data
  const last15List = useGetAllPlayersQuery({ ...ALL_PLAYERS, time_period: 'last_15' }, { skip: !ahead }).data
  const periodList = useGetAllPlayersQuery({
    ...ALL_PLAYERS,
    time_period: t.timePeriod,
    ...(t.timePeriod === 'custom' && t.customRange ? { start: t.customRange.start, end: t.customRange.end } : {}),
  }, { skip: !period }).data
  const board = useGetBoxScoreboardQuery(night, { skip: !ahead }).currentData
  const upcoming = useGetUpcomingDatesQuery(undefined, { skip: !ahead || isTonight }).data
  const matchupDate = isTonight ? undefined : night.replaceAll('-', '')
  const wantsMatchups = isTonight ? ahead || nightView : ahead && !!upcoming?.some(date => date.replaceAll('-', '') === matchupDate)
  const matchupRows = useGetMatchupsTodayQuery(matchupDate, { skip: !wantsMatchups }).currentData
  // The stored box lines carry usage; tonight's come from the box scores until they are stored.
  const noUsage = nightLines && !rosterDay?.players.some(p => p.usg != null)
  const slate = useGetBoxSlateValuesQuery(night, { skip: !noUsage }).currentData
  const { badges: injuries, loading: injuriesLoading } = useInjuries(view === 'night' || ahead ? night : null)

  const source = useMemo(() => zSource(seasonList, weights), [seasonList, weights])
  const last15Ranks = useMemo(() => valueRanks(last15List, weights), [last15List, weights])
  const seasonRanks = useMemo(() => (ahead ? valueRanks(seasonList, weights) : new Map<number, { rank: number }>()), [ahead, seasonList, weights])
  const meta = useMemo(() => buildTeamRosterStatMeta(
    periodList?.players ?? [],
    orderCategories(periodList?.categories?.length ? periodList.categories : DEFAULT_CATEGORIES),
    new Set(periodList?.reverse_categories ?? []),
    showAverages ? 'per_game' : 'totals',
    weights,
  ), [periodList, showAverages, weights])
  const leagueUsage = useMemo(() => new Map(
    (periodList?.players ?? []).flatMap(p => {
      const usage = playerUsgPct(p)
      return p.player_id != null && usage != null ? [[p.player_id, usage] as const] : []
    }),
  ), [periodList])
  const usage = useMemo(() => new Map((slate?.players ?? []).flatMap(line => {
    const value = parseFloat(line.usg)
    return Number.isFinite(value) ? [[Number(line.player_id), value] as const] : []
  })), [slate])
  const tips = useMemo(() => new Map((board?.games ?? []).flatMap(game =>
    [game.home, game.away].map(side => [fantasyProTeam(side.abbreviation), game.start_time] as const))), [board])
  const matchups = useMemo(() => new Map((matchupRows ?? []).map(m => [m.player_name, m])), [matchupRows])

  // ── the days to the right ──
  // The schedule starts at the picked night, never in the past.
  const scheduleDays = useMemo(
    () => weekScheduleDays(night > today ? night : today, t.scheduleLength),
    [night, today, t.scheduleLength],
  )
  // "Next 7 nights": tonight counts until its games start.
  const tonightIsOn = liveMoment(team?.live) !== null || (isTonight && nightView && !!rosterDay)
  const nextDays = useMemo(
    () => weekScheduleDays(ahead ? addDays(night, 1) : tonightIsOn ? addDays(tonight, 1) : tonight, ahead ? t.scheduleLength : 7),
    [ahead, night, tonight, tonightIsOn, t.scheduleLength],
  )

  // ── rows ──
  const who = (p: { player_id?: number | null; player_name: string; positions: string[]; pro_team: string }): BoardPlayer => ({
    id: p.player_id ?? null,
    name: p.player_name,
    positions: p.positions,
    team: p.pro_team,
    injury: injuryBadgeFor(injuries, p.player_name),
    move: null,
  })
  const nextAfter = (nbaTeam: string, date: string) => {
    const next = nextGameAfter(games, nbaTeam, date)
    return next && `${formatSlateDate(next.date, { weekday: 'short' })} ${versus(next)}`
  }
  const base = { ...EMPTY_ROW, counted: true }

  const nightRow = (row: SlotRow<RosterDayPlayer>): BoardRow => {
    const p = row.player
    if (!p) return { ...base, ...row, player: null }
    const line = !noSpoilers && rosterDayPlayerPlayed(p) ? p.stats : null
    const live = p.status === 'live'
    const soon = p.status === 'scheduled' && !!p.opponent
    const player = who(p)
    const z = line ? rosterDayPlayerZ(p, seasonList?.players, source) : null
    const used = p.usg ?? usage.get(p.player_id) ?? null
    // His team plays and he has not: no clock running beside him if he is out, or until it is known that he is not.
    const waits = live && !line && !p.on_court && !noSpoilers
    const sitsOut = waits && ruledOut(player.injury, night)
    const unsure = waits && injuriesLoading
    const game = nightGame(p, night, games, noSpoilers)
    return {
      ...base,
      ...row,
      player: { ...player, move: p.dropped ? 'Dropped' : p.added ? 'Added' : null },
      cells: line && { ...nightCells(line), usg_pct: { text: used == null ? '–' : used.toFixed(1) } },
      heat: line && heatmap && !live && source
        ? heatStyles(categoryZAgainstPool(gameAsPlayer(rosterDayLineStats(line)), source.pool, 'per_game', source.categories, new Set(source.reverseCategories)), dark)
        : {},
      z,
      explain: line && source && z != null
        ? () => explainGameLine(rosterDayLineStats(line), source.pool, source.categories, source.reverseCategories) : null,
      live: live && !noSpoilers,
      onCourt: !!p.on_court && !noSpoilers,
      game: game && (sitsOut || unsure) ? { ...game, clock: null } : game,
      note: line || soon || unsure ? null : sitsOut ? 'Out' : nightNote(p, noSpoilers),
      soon,
      out: soon && ruledOut(player.injury, night),
      next: p.opponent ? null : nextAfter(p.pro_team, night),
      matchup: rosterDay && soon ? rosterDayMatchup(rosterDay, p, matchups) ?? null : null,
      value: key => (key === 'z' ? z : key === 'usg_pct' ? used : line && nightValue(line, key as StatKey)),
    }
  }

  const aheadRow = (row: SlotRow<Player | RosterDayPlayer>): BoardRow => {
    const p = row.player
    if (!p) return { ...base, ...row, player: null }
    const player = who(p)
    const game = gameOn(games, p.pro_team, night)
    const out = !!game && ruledOut(player.injury, night)
    const tip = tips.get(p.pro_team)
    const id = p.player_id ?? -1
    const ranks = { last_15: last15Ranks.get(id)?.rank ?? null, season: seasonRanks.get(id)?.rank ?? null }
    const matchup = matchups.get(p.player_name)
    return {
      ...base,
      ...row,
      player: { ...player, move: 'dropped' in p && p.dropped ? 'Dropped' : 'added' in p && p.added ? 'Added' : null },
      game: game ? {
        opponent: game.opponent,
        title: versus(game),
        b2b: isBackToBackGameDay(games, p.pro_team, night),
        result: tip ? tipTime(tip) : '',
        clock: null,
        href: null,
      } : null,
      note: game ? null : 'No game',
      soon: !!game,
      out,
      matchup: game && matchup?.opponent === game.opponent ? matchup : null,
      ranks,
      games: gamesBetween(games, p.pro_team, [{ date: night }, ...nextDays] as typeof nextDays),
      value: key => (key === 'rank_last_15' ? ranks.last_15 : key === 'rank_season' ? ranks.season : null),
    }
  }

  const periodRow = (row: SlotRow<Player>): BoardRow => {
    const p = row.player
    if (!p) return { ...base, ...row, player: null }
    const id = p.player_id ?? -1
    const played = p.has_data !== false && p.stats.gp > 0
    const z = played ? meta.totalZ(id) : null
    const used = played ? rosterUsage(p, leagueUsage) : null
    const rank = played ? meta.rankByPlayerId.get(id) ?? null : null
    const zs = meta.zByPlayerId.get(id)
    return {
      ...base,
      ...row,
      player: who(p),
      cells: played ? { ...playerPeriodCells(p, showAverages), usg_pct: { text: used == null ? '–' : used.toFixed(1) } } : null,
      heat: played && heatmap && zs
        ? Object.fromEntries(STAT_KEYS.flatMap(key => {
          const style = key !== 'z' && rosterStatHeatEligible(key) ? rosterStatHeatStyle(zs[key], dark) : undefined
          return style ? [[key, style]] : []
        }))
        : {},
      z,
      explain: z != null ? () => meta.explain(id) : null,
      note: played ? null : 'No games in this period',
      rank,
      gp: played ? p.stats.gp : 0,
      counted: t.isCounted(p.player_name),
      value: key => (key === 'z' ? z : key === 'usg_pct' ? used : key === 'rank' ? rank : key === 'gp' ? p.stats.gp : periodValue(p, key as StatKey, showAverages)),
    }
  }

  const scheduleRow = (row: SlotRow<Player>): BoardRow => {
    const p = row.player
    if (!p) return { ...base, ...row, player: null }
    const inDays = gamesBetween(games, p.pro_team, scheduleDays)
    return { ...base, ...row, player: who(p), games: inDays, value: key => (key === 'games' ? inDays : null) }
  }

  const roster = team?.players ?? null
  const lineup = <P extends { player_id?: number | null; player_name: string; lineup_slot?: string | null }>(players: readonly P[]) =>
    lineupRows(players, p => String(p.player_id ?? p.player_name))
  /** Undefined while the players are on their way, null when the server has none. */
  const lineupOrder: BoardRow[] | null | undefined =
    nightView ? rosterDay && lineup(rosterDay.players).map(nightRow)
    : !t.gamesReady && !period ? undefined
    : ahead ? (rosterDay ? lineup<Player | RosterDayPlayer>(rosterDay.players).map(aheadRow) : roster && lineup<Player | RosterDayPlayer>(roster).map(aheadRow))
    : period ? (t.periodReady ? roster && lineup(roster).map(periodRow) : undefined)
    : roster && lineup(roster).map(scheduleRow)

  const canFilterPlayed = nightView && !!rosterDay && rosterDayCanFilterPlayed(rosterDay, noSpoilers)
  const listed = canFilterPlayed && t.onlyPlayed ? lineupOrder?.filter(row => row.cells) : lineupOrder
  const rows = sort ? listed && sortBoard(listed.filter(row => row.player), row => row.value(sort.key), sort.dir) : listed

  // ── the team's line in the heading ──
  const head: BoardHead = { title: 'Starters', note: '', cells: null, z: null, explain: null, live: false, gp: null }
  if (nightView && rosterDay) Object.assign(head, nightHead(rosterDay, noSpoilers, source, seasonList?.players))
  else if (ahead) {
    const starters = (lineupOrder ?? []).filter(row => !row.bench && row.game && !row.out)
    if (lineupOrder) head.note = `${starters.length} play`
  } else if (period) {
    const players = (roster ?? []).filter(p => p.has_data !== false && p.stats.gp > 0 && t.isCounted(p.player_name))
    const totals = rosterTotals(players, showAverages)
    head.title = showAverages ? 'Team avg' : 'Team total'
    head.note = t.periodReady ? count(players.length, 'player') : 'Loading…'
    if (players.length > 0 && t.periodReady) {
      head.cells = teamPeriodCells(totals, showAverages)
      head.z = weightedZ(players.map(p => ({ z: meta.totalZ(p.player_id ?? -1), gp: p.stats.gp })))
      head.gp = totals.gp
    }
  } else if (view === 'schedule') {
    head.title = 'Players'
    head.note = 'with a game'
  }

  const teams = (ahead && rosterDay ? rosterDay.players : roster ?? []).map(p => p.pro_team)
  return {
    rows,
    head,
    canFilterPlayed,
    canColor: period || (nightView && !noSpoilers),
    scheduleDays,
    nextDays,
    /** How many of the roster have a game that day; a dash until the NBA schedule is in. */
    playingOn: (date: string) => (t.gamesReady ? rosterNightCount(teams, games, date).play : '–'),
    weighted: weights !== undefined,
    weights,
  }
}

export type TeamBoard = ReturnType<typeof useTeamBoard>

function nightHead(day: RosterDay, hidden: boolean, source: ZScoreSource | undefined, season: Player[] | undefined): Partial<BoardHead> {
  if (hidden) return { note: 'scores hidden' }
  const totals = starterTotals(day.players)
  const live = liveRosterMoment(day) === 'live'
  if (totals.games === 0) {
    const waiting = day.players.filter(p => !isBench(p.lineup_slot) && p.opponent).length
    return { live, note: live ? `${waiting} play` : 'nobody played' }
  }
  return {
    live,
    note: `${live ? 'so far' : 'total'} · ${count(totals.games, 'game')}`,
    cells: nightCells(totals),
    z: rosterDayTotalsZ(totals, season, source),
    explain: source ? () => explainRosterDayTotals(totals, source) : null,
  }
}
