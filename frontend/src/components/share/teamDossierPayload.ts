import type { ActivityMove } from '../../types/activity'
import type { DraftPick, Player, SlotUsage, TeamDetail, TeamTimeSeriesPoint } from '../../types/api'
import { normalizePlayerName } from '../../utils/playerName'
import { getHeatmapColor } from '../../utils/colorUtils'
import { buildPerGameValueRanksByPlayerId } from '../../utils/playerRankings'
import { rankValue, TOTAL_METRIC } from '../../pages/standingsRaceMetrics'
import { formatAsOf, formatPoints, rotoPlace } from './shareCardFormat'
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
}

export interface TeamDossier {
  teamId: number
  name: string
  nameLead: string
  nameTail: string
  asOf: string
  liveLabel: string | null
  heroRank: string
  heroOf: string
  heroPoints: string
  heroPointsOf: string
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
  current: { cat: string; points: number | null; tone: StandingTone }[]
  periods: TeamWindowHeader[]
  windows: { cat: string; cells: TeamPlace[] }[]
  charts: TeamSpark[]
  teamCount: number
}

export interface BuildTeamDossierInput {
  teamId: number
  teamCount: number
  periods: TeamPeriodBundle[]
  players: Player[] | null
  series: TeamTimeSeriesPoint[] | null
  moves?: ActivityMove[] | null
  draftPicks?: DraftPick[] | null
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
): TeamRosterRow[] {
  const onTeam = (detail?.players ?? []).filter((player) => player.team_id === teamId && player.status === 'ONTEAM')
  const ranks = players?.length ? buildPerGameValueRanksByPlayerId(players) : new Map<number, { rank: number; totalZ: number }>()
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

function chartsFor(teamId: number, categories: string[], series: TeamTimeSeriesPoint[] | null): TeamSpark[] {
  const empty = (label: string, rankChart = false): TeamSpark => ({
    label, rankChart, values: [], firstDate: null, lastDate: null,
  })
  if (!series?.length) return [...categories.map((cat) => empty(cat)), empty('Total'), empty('Rank', true)]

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
  }))
  const total = {
    label: 'Total',
    rankChart: false,
    values: valuesOf((point) => rankValue(point, TOTAL_METRIC)),
    firstDate: categoryCharts[0]?.firstDate ?? null,
    lastDate: categoryCharts[0]?.lastDate ?? null,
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
  }
  return [...categoryCharts, total, rank]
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
    liveLabel: season?.live?.active ? 'Live' : null,
    heroRank: season?.ranking_stats.rank != null ? `#${season.ranking_stats.rank}` : '—',
    heroOf: `of ${teamCount}`,
    heroPoints: season?.ranking_stats.total_points != null ? formatPoints(season.ranking_stats.total_points) : '—',
    heroPointsOf: `of ${pointsOf}`,
    heroGp: gp != null && gp > 0 ? String(Math.round(gp)) : '—',
    trades: activity.trades,
    adds: activity.adds,
    drops: activity.drops,
    roster: rosterRows(input.teamId, season, input.players, input.moves ?? [], input.draftPicks ?? []),
    slots: slotRows(season?.slot_usage),
    categories,
    current: categories.map((cat) => {
      const points = season?.category_ranks[cat]
      const value = points != null && Number.isFinite(points) ? points : null
      return { cat, points: value, tone: standingTone(value ?? 0, teamCount) }
    }),
    periods,
    windows: categories.map((cat) => ({
      cat,
      cells: TEAM_WINDOWS.map((key) => {
        const detail = input.periods.find((period) => period.key === key)?.detail
        return placeOf(detail?.category_ranks[cat], teamCount)
      }),
    })),
    charts: chartsFor(input.teamId, categories, input.series),
    teamCount,
  }
}

export function teamDossierContentKey(dossier: TeamDossier): string {
  return [
    dossier.name,
    dossier.heroRank,
    dossier.heroPoints,
    dossier.roster.map((row) => `${row.playerId ?? ''}:${row.rank ?? ''}`).join(','),
    dossier.windows.map((row) => row.cells.map((cell) => cell.place ?? '').join(',')).join('|'),
    dossier.charts.map((chart) => chart.values.at(-1) ?? '').join(','),
  ].join('#')
}

export function teamShareMessage(dossier: Pick<TeamDossier, 'name' | 'heroRank' | 'heroPoints'>, url: string): string {
  return [`${dossier.name} ${dossier.heroRank} · ${dossier.heroPoints} roto points`, url].join('\n')
}

export function teamShareUrl(teamId: number): string {
  return `${window.location.origin}/team/${teamId}`
}
