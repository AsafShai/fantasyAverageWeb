import { weightsParam, type CategoryWeights } from '../../utils/categoryWeights'
import type { ActivityMove } from '../../types/activity'
import type { DraftPick, Player, SlotUsage, TeamDetail, TeamTimeSeriesPoint } from '../../types/api'
import { normalizePlayerName } from '../../utils/playerName'
import { getHeatmapColor } from '../../utils/colorUtils'
import { buildPerGameValueRanksByPlayerId } from '../../utils/playerRankings'
import { rankValue, TOTAL_METRIC } from '../../pages/standingsRaceMetrics'
import { formatAsOf, formatPercent, formatPoints, rotoPlace } from './shareCardFormat'
import { windowCategories } from './playerDossierPayload'
import { SLOT_CAPS, SLOT_NAMES, type SlotName } from '../../utils/slotProjection'

export const TEAM_WINDOWS = ['season', 'last_30', 'last_15', 'last_7'] as const
export type TeamWindowKey = (typeof TEAM_WINDOWS)[number]

const WINDOW_LABEL: Record<TeamWindowKey, string> = {
  season: 'Season',
  last_30: 'Last 30',
  last_15: 'Last 15',
  last_7: 'Last 7',
}

export interface TeamPeriodBundle {
  key: TeamWindowKey
  detail: TeamDetail | null
}

/** How the player joined the team he is on now. */
export type RosterOrigin = 'draft' | 'trade' | 'pickup'

export interface TeamRosterRow {
  playerId: number | null
  name: string
  positions: string
  /** NBA team code, for the logo. */
  nba: string
  rank: number | null
  /** Season z-score from the same ranking as `rank`. */
  z: number | null
  origin: RosterOrigin | null
  /** On the fantasy team's injured reserve slot. */
  ir: boolean
}

export interface TeamSlotRow {
  slot: string
  used: number
  cap: number
  remaining: number
}

export interface TeamPlace {
  place: number | null
  /** 1 is first (bold green), 0 is last (dark red). */
  heat: number | null
}

/** Same bands as the team page category chips. Points are the roto score. */
export type StandingTone = 'top' | 'high' | 'mid' | 'low'

export function standingTone(points: number, teamCount: number): StandingTone {
  if (points >= teamCount) return 'top'
  const share = points / Math.max(teamCount, 1)
  if (share >= 0.66) return 'high'
  if (share > 0.33) return 'mid'
  return 'low'
}

export interface TeamWindowHeader {
  key: TeamWindowKey
  label: string
  rank: number | null
  points: number | null
  best: boolean
}

export interface TeamSpark {
  label: string
  /** Higher is better, except the rank chart where 1 is the top. */
  rankChart: boolean
  values: number[]
  firstDate: string | null
  lastDate: string | null
  /** ISO day of each point. */
  days: string[]
  /** The league's middle on this chart (an average team), drawn as the baseline. */
  middle: number
}

/** Nights behind one point of the value line. */
export const VALUE_NIGHTS = 10

/** The team's own production in a category, night by night: per game over
 * the last VALUE_NIGHTS nights it played, every night weighted by its games
 * (totals over games, makes over attempts), so a two-game night does not
 * count like a ten-game one. */
export interface TeamValueTrend {
  cat: string
  /** One point per night the team played, in the stat's units (a percentage runs 0-100). */
  values: number[]
  /** ISO day of each point. */
  days: string[]
  /** The whole league's season average, per game. */
  league: number | null
  /** The team's season average, per game. */
  season: number | null
  percent: boolean
}

export interface TeamDossier {
  teamId: number
  name: string
  nameLead: string
  nameTail: string
  asOf: string
  /** "Dec 3": the last day of the standings series, when there is one. */
  through: string | null
  liveLabel: string | null
  heroRank: string
  heroOf: string
  heroPoints: string
  heroPointsOf: string
  /** The category weights behind the roster's ranks and z. Undefined: even. */
  weights?: CategoryWeights
  heroGp: string
  /** Trades this team was in. */
  trades: number
  /** Players added from free agency (adds and waivers). */
  adds: number
  /** Players dropped to free agency. */
  drops: number
  roster: TeamRosterRow[]
  slots: TeamSlotRow[]
  categories: string[]
  current: { cat: string; points: number | null; tone: StandingTone; value: string | null }[]
  periods: TeamWindowHeader[]
  windows: { cat: string; cells: TeamPlace[] }[]
  charts: TeamSpark[]
  /** Per category, when the daily totals are loaded. */
  valueTrends: TeamValueTrend[]
  teamCount: number
}

export interface BuildTeamDossierInput {
  teamId: number
  teamCount: number
  periods: TeamPeriodBundle[]
  players: Player[] | null
  series: TeamTimeSeriesPoint[] | null
  /** Season totals by day for every team (the `snapshot` source). */
  totals?: TeamTimeSeriesPoint[] | null
  moves?: ActivityMove[] | null
  draftPicks?: DraftPick[] | null
  /** The category weights behind the roster's ranks and z. Undefined: even. */
  weights?: CategoryWeights
}

/** League place as a heatmap color. First is bold green, last is dark red. */
export function placeHeatColor(place: number, teamCount: number): string {
  const t = teamCount <= 1 ? 1 : 1 - (place - 1) / Math.max(1, teamCount - 1)
  return getHeatmapColor(Math.max(0, Math.min(1, t)), false)
}

function splitName(name: string): { lead: string; tail: string } {
  const parts = name.trim().split(/\s+/)
  if (parts.length < 2) return { lead: name, tail: '' }
  return { lead: parts.slice(0, -1).join(' '), tail: parts[parts.length - 1] }
}

function positionsOf(player: Player): string {
  return player.positions.filter((position) => position && position !== 'Unknown').join('/')
}

function placeOf(points: number | undefined, teamCount: number): TeamPlace {
  if (points == null || !Number.isFinite(points) || teamCount < 1) return { place: null, heat: null }
  const place = rotoPlace(points, teamCount)
  const heat = teamCount <= 1 ? 1 : 1 - (place - 1) / Math.max(1, teamCount - 1)
  return { place, heat }
}

/** Average rank for ties, matching the standings race. Higher roto total is better. */
export function bumpRanks(rows: { teamId: number; value: number }[]): Map<number, number> {
  const sorted = [...rows].sort((a, b) => b.value - a.value)
  const ranks = new Map<number, number>()
  let i = 0
  while (i < sorted.length) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1].value === sorted[i].value) j++
    const avg = (i + 1 + (j + 1)) / 2
    for (let k = i; k <= j; k++) ranks.set(sorted[k].teamId, avg)
    i = j + 1
  }
  return ranks
}

function samePlayer(playerId: number | null, nameKey: string, candidate: { player_id: number; name: string }): boolean {
  return (playerId != null && candidate.player_id === playerId) || normalizePlayerName(candidate.name) === nameKey
}

/**
 * Players this move brought onto `teamId`. A trade lists one side under
 * `added` and the other side under `dropped` (what that team received).
 */
function arrivals(move: ActivityMove, teamId: number): { player_id: number; name: string }[] {
  if (move.kind === 'trade') {
    if (move.team_id === teamId) return move.added
    if (move.other_team_id === teamId) return move.dropped
    return []
  }
  if ((move.kind === 'add' || move.kind === 'waiver') && move.team_id === teamId) return move.added
  return []
}

/**
 * The latest way this player joined `teamId`. A later trade or free-agent
 * pickup beats the draft. Drafted and still here, with no later arrival, is a draft.
 */
export function rosterOrigin(
  playerId: number | null,
  name: string,
  teamId: number,
  moves: ActivityMove[],
  picks: DraftPick[],
): RosterOrigin | null {
  const key = normalizePlayerName(name)
  let latest: { at: string; origin: RosterOrigin } | null = null
  for (const move of moves) {
    const joined = arrivals(move, teamId).some((player) => samePlayer(playerId, key, player))
    if (!joined) continue
    const origin: RosterOrigin = move.kind === 'trade' ? 'trade' : 'pickup'
    if (!latest || move.at > latest.at) latest = { at: move.at, origin }
  }
  if (latest) return latest.origin
  const draftedHere = picks.some((pick) => pick.team_id === teamId && normalizePlayerName(pick.player_name) === key)
  return draftedHere ? 'draft' : null
}

/** Trades the team was in, players added from free agency, players dropped to it. */
export function activityCounts(teamId: number, moves: ActivityMove[]): { trades: number; adds: number; drops: number } {
  let trades = 0
  let adds = 0
  let drops = 0
  for (const move of moves) {
    if (move.kind === 'trade' && (move.team_id === teamId || move.other_team_id === teamId)) trades += 1
    else if ((move.kind === 'add' || move.kind === 'waiver') && move.team_id === teamId) {
      adds += move.added.length
      drops += move.dropped.length
    } else if (move.kind === 'drop' && move.team_id === teamId) drops += move.dropped.length
  }
  return { trades, adds, drops }
}

function rosterRows(
  teamId: number,
  detail: TeamDetail | null,
  players: Player[] | null,
  moves: ActivityMove[],
  picks: DraftPick[],
  weights?: CategoryWeights,
): TeamRosterRow[] {
  const onTeam = (detail?.players ?? []).filter((player) => player.team_id === teamId && player.status === 'ONTEAM')
  const ranks = players?.length ? buildPerGameValueRanksByPlayerId(players, undefined, undefined, weights) : new Map<number, { rank: number; totalZ: number }>()
  return onTeam
    .map((player) => {
      const summary = player.player_id != null ? ranks.get(player.player_id) : undefined
      return {
        playerId: player.player_id ?? null,
        name: player.player_name,
        positions: positionsOf(player),
        nba: player.pro_team,
        rank: summary?.rank ?? null,
        z: summary?.totalZ ?? null,
        origin: rosterOrigin(player.player_id ?? null, player.player_name, teamId, moves, picks),
        ir: player.lineup_slot === 'IR',
      }
    })
    .sort((a, b) => {
      if (a.rank == null && b.rank == null) return a.name.localeCompare(b.name)
      if (a.rank == null) return 1
      if (b.rank == null) return -1
      return a.rank - b.rank || a.name.localeCompare(b.name)
    })
}

function slotRows(usage: Record<string, SlotUsage> | undefined): TeamSlotRow[] {
  if (!usage) return []
  const known = SLOT_NAMES.filter((slot) => usage[slot])
  const extra = Object.keys(usage).filter((slot) => !SLOT_NAMES.includes(slot as SlotName))
  return [...known, ...extra].map((slot) => {
    const row = usage[slot]
    const cap = row.cap || SLOT_CAPS[slot as SlotName] || 0
    return { slot, used: row.games_used, cap, remaining: row.remaining }
  })
}

function dayLabel(iso: string): string {
  const [, month, day] = iso.slice(0, 10).split('-').map(Number)
  if (!month || !day) return iso
  return `${month}/${day}`
}

function chartsFor(teamId: number, categories: string[], series: TeamTimeSeriesPoint[] | null, teamCount: number): TeamSpark[] {
  const mid = (teamCount + 1) / 2
  const totalMid = mid * categories.length
  const empty = (label: string, middle: number, rankChart = false): TeamSpark => ({
    label, rankChart, values: [], firstDate: null, lastDate: null, days: [], middle,
  })
  if (!series?.length) return [...categories.map((cat) => empty(cat, mid)), empty('Total', totalMid), empty('Rank', mid, true)]

  const byDate = new Map<string, TeamTimeSeriesPoint[]>()
  for (const point of series) {
    const day = point.date.slice(0, 10)
    const list = byDate.get(day) ?? []
    list.push(point)
    byDate.set(day, list)
  }
  const days = [...byDate.keys()].sort().filter((day) => byDate.get(day)!.some((point) => point.team_id === teamId))
  const ours = (day: string) => byDate.get(day)!.find((point) => point.team_id === teamId)!
  const valuesOf = (read: (point: TeamTimeSeriesPoint, day: string) => number) =>
    days.map((day) => read(ours(day), day)).filter((value) => Number.isFinite(value))

  const categoryCharts = categories.map((cat) => ({
    label: cat,
    rankChart: false,
    values: valuesOf((point) => rankValue(point, cat)),
    firstDate: days[0] ? dayLabel(days[0]) : null,
    lastDate: days.length ? dayLabel(days[days.length - 1]) : null,
    days,
    middle: mid,
  }))
  const total = {
    label: 'Total',
    rankChart: false,
    values: valuesOf((point) => rankValue(point, TOTAL_METRIC)),
    firstDate: categoryCharts[0]?.firstDate ?? null,
    lastDate: categoryCharts[0]?.lastDate ?? null,
    days,
    middle: totalMid,
  }
  const rank = {
    label: 'Rank',
    rankChart: true,
    values: days.map((day) => {
      const rows = byDate.get(day)!
        .map((point) => ({ teamId: point.team_id, value: rankValue(point, TOTAL_METRIC) }))
        .filter((row) => Number.isFinite(row.value))
      return bumpRanks(rows).get(teamId) ?? NaN
    }).filter((value) => Number.isFinite(value)),
    firstDate: total.firstDate,
    lastDate: total.lastDate,
    days,
    middle: mid,
  }
  return [...categoryCharts, total, rank]
}

/** Makes and attempts behind a percentage category, as the totals name them. */
const SHOOTING: Record<string, [string, string]> = { 'FG%': ['FGM', 'FGA'], 'FT%': ['FTM', 'FTA'], '3P%': ['3PM', '3PA'] }
const TOTAL_FIELD: Record<string, keyof TeamTimeSeriesPoint> = {
  '3PM': 'three_pm', REB: 'reb', AST: 'ast', STL: 'stl', BLK: 'blk', PTS: 'pts',
}

function totalOf(point: TeamTimeSeriesPoint, key: string): number | null {
  const value = point.values?.[key] ?? (TOTAL_FIELD[key] ? point[TOTAL_FIELD[key]] : undefined)
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** [amount, per]: a counting stat over games, or makes over attempts. */
function readPair(point: TeamTimeSeriesPoint, cat: string): [number, number] | null {
  const shooting = SHOOTING[cat]
  const top = totalOf(point, shooting ? shooting[0] : cat)
  const bottom = shooting ? totalOf(point, shooting[1]) : (point.gp ?? null)
  return top == null || bottom == null ? null : [top, bottom]
}

/**
 * The value line of every category. The totals are the season so far on each
 * day, so a night is one day minus the day before. Only nights with NBA games
 * count (a day on which some team in the league played); each point pools the
 * last VALUE_NIGHTS of them (fewer at the start of the season, like the player
 * poster's first games): totals over games, makes over attempts, so every
 * night weighs as many games as the team played in it, and a night it sat out
 * weighs nothing.
 */
export function valueTrendsFor(teamId: number, categories: string[], totals: TeamTimeSeriesPoint[] | null | undefined, window = VALUE_NIGHTS): TeamValueTrend[] {
  if (!totals?.length) return []
  const day = (point: TeamTimeSeriesPoint) => point.date.slice(0, 10)
  const ours = new Map(totals.filter((point) => point.team_id === teamId).map((point) => [day(point), point]))
  if (!ours.size) return []

  // NBA nights: days on which any team's games went up.
  const byTeam = new Map<number, TeamTimeSeriesPoint[]>()
  for (const point of totals) byTeam.set(point.team_id, [...(byTeam.get(point.team_id) ?? []), point])
  const played = new Set<string>()
  const latest: TeamTimeSeriesPoint[] = []
  for (const rows of byTeam.values()) {
    rows.sort((a, b) => a.date.localeCompare(b.date))
    let gp = 0
    for (const point of rows) {
      if ((point.gp ?? 0) > gp) played.add(day(point))
      gp = point.gp ?? gp
    }
    latest.push(rows[rows.length - 1])
  }
  const nightDays = [...played].sort()

  const trends: TeamValueTrend[] = []
  for (const cat of categories) {
    const percent = cat in SHOOTING || cat.endsWith('%')
    const scale = percent ? 100 : 1
    // What the team added on each NBA night: [amount, games or attempts].
    const nights: { top: number; bottom: number }[] = []
    let prev: [number, number] = [0, 0]
    let readable = true
    for (const night of nightDays) {
      const point = ours.get(night)
      const pair = point ? readPair(point, cat) : null
      if (point && !pair) { readable = false; break }
      const now = pair ?? prev
      nights.push({ top: now[0] - prev[0], bottom: now[1] - prev[1] })
      prev = now
    }
    if (!readable) continue
    const values: number[] = []
    const days: string[] = []
    nights.forEach((_, index) => {
      const run = nights.slice(Math.max(0, index - window + 1), index + 1)
      const bottom = run.reduce((sum, row) => sum + row.bottom, 0)
      if (bottom <= 0) return
      values.push((run.reduce((sum, row) => sum + row.top, 0) / bottom) * scale)
      days.push(nightDays[index])
    })
    if (values.length < 2) continue
    let leagueTop = 0
    let leagueBottom = 0
    for (const point of latest) {
      const pair = readPair(point, cat)
      if (pair) { leagueTop += pair[0]; leagueBottom += pair[1] }
    }
    trends.push({
      cat,
      values,
      days,
      league: leagueBottom > 0 ? (leagueTop / leagueBottom) * scale : null,
      season: prev[1] > 0 ? (prev[0] / prev[1]) * scale : null,
      percent,
    })
  }
  return trends
}

/** "Dec 3": the last day the standings series has this team on. */
export function seriesThrough(teamId: number, series: TeamTimeSeriesPoint[] | null): string | null {
  const last = (series ?? []).filter((point) => point.team_id === teamId).map((point) => point.date.slice(0, 10)).sort().at(-1)
  if (!last) return null
  const date = new Date(`${last}T00:00:00`)
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** The team's per-game average for a category: "45.3%" or "16.5". */
export function categoryValue(detail: TeamDetail | null, cat: string): string | null {
  const value = detail?.ranking_stats.stats?.[cat] ?? detail?.raw_averages.stats?.[cat]
  if (value == null || !Number.isFinite(value)) return null
  return cat.endsWith('%') ? `${formatPercent(value)}%` : value.toFixed(1)
}

export function buildTeamDossier(input: BuildTeamDossierInput): TeamDossier {
  const season = input.periods.find((period) => period.key === 'season')?.detail ?? null
  const categories = windowCategories(season ? Object.keys(season.category_ranks) : [])
  const teamCount = Math.max(1, input.teamCount)
  const name = season?.team.team_name ?? 'Team'
  const { lead, tail } = splitName(name)

  const periods: TeamWindowHeader[] = TEAM_WINDOWS.map((key) => {
    const detail = input.periods.find((period) => period.key === key)?.detail ?? null
    return {
      key,
      label: WINDOW_LABEL[key],
      rank: detail?.ranking_stats.rank ?? null,
      points: detail?.ranking_stats.total_points ?? null,
      best: false,
    }
  })
  const scored = periods.filter((period) => period.points != null)
  const best = scored.length ? Math.max(...scored.map((period) => period.points!)) : null
  if (best != null && scored.filter((period) => period.points === best).length === 1) {
    periods.forEach((period) => { period.best = period.points === best })
  }

  const pointsOf = teamCount * Math.max(categories.length, 1)
  const gp = season?.raw_averages.gp
  const activity = activityCounts(input.teamId, input.moves ?? [])
  return {
    teamId: input.teamId,
    name,
    nameLead: lead,
    nameTail: tail,
    asOf: formatAsOf(season?.data_date),
    through: seriesThrough(input.teamId, input.series),
    liveLabel: season?.live?.active ? 'Live' : null,
    heroRank: season?.ranking_stats.rank != null ? `#${season.ranking_stats.rank}` : '—',
    heroOf: `of ${teamCount}`,
    heroPoints: season?.ranking_stats.total_points != null ? formatPoints(season.ranking_stats.total_points) : '—',
    heroPointsOf: `of ${pointsOf}`,
    heroGp: gp != null && gp > 0 ? String(Math.round(gp)) : '—',
    trades: activity.trades,
    adds: activity.adds,
    drops: activity.drops,
    roster: rosterRows(input.teamId, season, input.players, input.moves ?? [], input.draftPicks ?? [], input.weights),
    weights: input.weights,
    slots: slotRows(season?.slot_usage),
    categories,
    current: categories.map((cat) => {
      const points = season?.category_ranks[cat]
      const value = points != null && Number.isFinite(points) ? points : null
      return { cat, points: value, tone: standingTone(value ?? 0, teamCount), value: categoryValue(season, cat) }
    }),
    periods,
    windows: categories.map((cat) => ({
      cat,
      cells: TEAM_WINDOWS.map((key) => {
        const detail = input.periods.find((period) => period.key === key)?.detail
        return placeOf(detail?.category_ranks[cat], teamCount)
      }),
    })),
    charts: chartsFor(input.teamId, categories, input.series, teamCount),
    valueTrends: valueTrendsFor(input.teamId, categories, input.totals),
    teamCount,
  }
}

export function teamDossierContentKey(dossier: TeamDossier): string {
  return [
    dossier.name,
    weightsParam(dossier.weights) ?? '',
    dossier.heroRank,
    dossier.heroPoints,
    dossier.roster.map((row) => `${row.playerId ?? ''}:${row.rank ?? ''}`).join(','),
    dossier.windows.map((row) => row.cells.map((cell) => cell.place ?? '').join(',')).join('|'),
    dossier.charts.map((chart) => chart.values.at(-1) ?? '').join(','),
    dossier.valueTrends.map((trend) => `${trend.cat}:${trend.values.at(-1)?.toFixed(2) ?? ''}`).join(','),
  ].join('#')
}

export function teamShareMessage(dossier: Pick<TeamDossier, 'name' | 'heroRank' | 'heroPoints'>, url: string): string {
  return [`${dossier.name} ${dossier.heroRank} · ${dossier.heroPoints} roto points`, url].join('\n')
}

export function teamShareUrl(teamId: number): string {
  return `${window.location.origin}/team/${teamId}`
}
