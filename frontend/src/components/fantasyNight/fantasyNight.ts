import type { Player, Team } from '../../types/api'
import type { SlateLine, SlateValues } from '../../types/boxScore'
import { orderCategories } from '../../utils/statOrder'
import { CATEGORY_LABELS, type ScoreExplanation } from '../../utils/playerRankings'
import { explainGameLine, slatePlayedSeconds, slateReferencePool } from '../boxScores/slateValues'
import { FANTASY_LINEUP_DOT_CLASS, fantasyLineupState, type FantasyLineupState } from '../boxScores/fantasyLineupMark'
import { slateCategoryTotals, type SlateCategoryTotals } from '../boxScores/slateCategoryTotals'

/** One fantasy category under a player's line: the stat, and its share of the Night Z. */
export interface NightStatCell {
  category: string
  label: string
  /** "53%", "4", or "—" for a percentage with no attempts. */
  value: string
  /** Makes-attempts under a shooting category ("8-15"); null for counting stats. */
  sub: string | null
  /** Nothing to show: no attempts, or a count of zero. Drawn in grey. */
  empty: boolean
  /** The category's own Z against the season pool, before its weight. */
  z: number | null
  /** The category's weight in the Night Z: 1 by default, 0 when punted. */
  weight: number
}

export type NightLineup = FantasyLineupState | 'unknown'
/** The light beside a player's fantasy team: did the team start him? */
export const NIGHT_LINEUP: Record<NightLineup, { label: string; dot: string }> = {
  started: { label: 'Started', dot: FANTASY_LINEUP_DOT_CLASS.started },
  bench: { label: 'Benched', dot: FANTASY_LINEUP_DOT_CLASS.bench },
  ir: { label: 'IR', dot: FANTASY_LINEUP_DOT_CLASS.ir },
  unknown: { label: 'Lineup unknown', dot: 'border border-mark' },
}

export interface NightPlayer {
  line: SlateLine
  /** Night Z: the mean of the category Z's, each times its weight. With every
   * weight at 1 it is the number Box Scores gives the line. */
  z: number
  lineup: NightLineup
  minutes: number
  stats: NightStatCell[]
}

/** One category of a team's night: the mean of its starters' Z there. */
export interface NightTeamStat {
  category: string
  label: string
  /** Null when no starter has a Z in the category. */
  z: number | null
  /** The category's weight in the Night Z: 0 when punted. */
  weight: number
  lowerIsBetter: boolean
}

export interface NightTeam {
  /** Stable key for the filter: `t<team_id>` when the league list knows the team. */
  key: string
  name: string
  teamId: number | null
  /** 1 = best starters' exact average. Null for a team whose only players were on the bench. */
  rank: number | null
  /** Shares its rank with another team. */
  tied: boolean
  /** Lowest rank of the night (and not also the best). */
  last: boolean
  /** Mean Night Z of the players it started, rounded to 2 places for display.
   * The rank follows the exact mean, so two teams can show the same number
   * without being tied. */
  avg: number | null
  benchAvg: number | null
  /** The starters' average a category at a time, in the board's order. */
  stats: NightTeamStat[]
  starterTotals: SlateCategoryTotals | null
  starters: NightPlayer[]
  /** Bench and IR players who played: not in the average. */
  bench: NightPlayer[]
  /** Players still in a game while only finished games count: shown, but in
   * neither average nor the rank. */
  playing?: NightPlayer[]
}

export interface NightTeamRef {
  key: string
  name: string
  teamId: number | null
}

export type NightPlayerFilter = 'all' | 'rostered' | 'starters' | 'fa'
export type NightPlayerStatView = 'stats' | 'z'

export interface NightPlayerRow extends NightPlayer {
  /** Unweighted category breakdown; the row's Night Z applies the saved weights. */
  explanation: ScoreExplanation | null
  fantasyTeam: NightTeamRef | null
  ownership: 'rostered' | 'fa' | 'unknown'
  seconds: number
  usage: number | null
}

export type RankedNightPlayerRow = NightPlayerRow & { rank: number }

export function nightPlayerStatValue(row: NightPlayerRow, stat: NightStatCell | undefined) {
  if (!stat || (!stat.category.endsWith('%') && !Number.isFinite(row.line.stats[stat.category]))) return '—'
  return stat.value
}

/** Unweighted Z used for the heatmap, value display, and category sorting. */
export function nightPlayerStatZ(row: NightPlayerRow, stat: NightStatCell | undefined) {
  const z = stat?.z
  return z != null && Number.isFinite(z) && nightPlayerStatValue(row, stat) !== '—' ? z : null
}

export interface FantasyNightBoard {
  /** Ranked teams first, then teams whose only players sat on the bench. */
  teams: NightTeam[]
  /** League teams with no player on the floor. */
  idle: NightTeamRef[]
  /** Every league team, for the filter: the list's order, then any team only the slate names. */
  allTeams: NightTeamRef[]
  rankedCount: number
  playerCount: number
  categories: string[]
}

const PERCENT_SOURCE: Record<string, keyof Pick<SlateLine, 'fg' | 'ft' | 'fg3'>> = { 'FG%': 'fg', 'FT%': 'ft', '3P%': 'fg3' }

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function rawMean(values: number[]): number | null {
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null
}

function mean(values: number[]): number | null {
  const raw = rawMean(values)
  return raw == null ? null : round2(raw)
}

/** Two averages closer than this are the same night: float noise, not a lead. */
const TIE_EPSILON = 1e-9

/** "8-15" → [8, 15]. */
function madeAttempts(text: string | undefined): [number, number] {
  const [made, attempts] = (text ?? '').split('-').map(Number)
  return [Number.isFinite(made) ? made : 0, Number.isFinite(attempts) ? attempts : 0]
}

/** Category weights for the Night Z: a category the record leaves out counts at 1. */
export type NightWeights = Readonly<Record<string, number>>

function weightOf(weights: NightWeights | undefined, category: string): number {
  return weights?.[category] ?? 1
}

/**
 * The line's Night Z under the weights: each category Z times its weight, over
 * the number of categories, as Player Rankings scores a player.
 */
function weightedNightZ(explained: ScoreExplanation, weights: NightWeights | undefined): number {
  if (!weights || explained.categories.length === 0) return explained.totalZ
  return explained.categories.reduce((sum, c) => sum + c.z * weightOf(weights, c.category), 0) / explained.categories.length
}

function statCell(line: SlateLine, category: string, z: number | null, weight: number): NightStatCell {
  const label = CATEGORY_LABELS[category] ?? category
  const source = PERCENT_SOURCE[category]
  if (source) {
    const [made, attempts] = madeAttempts(line[source])
    return {
      category,
      label,
      value: attempts > 0 ? `${Math.round((made / attempts) * 100)}%` : '—',
      sub: `${made}-${attempts}`,
      empty: attempts === 0,
      z,
      weight,
    }
  }
  const raw = line.stats[category] ?? 0
  return {
    category,
    label,
    value: String(raw),
    sub: category === '3PM' ? line.fg3 || null : null,
    empty: raw === 0,
    z,
    weight,
  }
}

function lineupOf(line: SlateLine): NightLineup {
  return fantasyLineupState(line) ?? 'unknown'
}

function byZ(a: NightPlayer, b: NightPlayer) {
  return b.z - a.z || a.line.name.localeCompare(b.line.name)
}

function scoreNightPlayer(line: SlateLine, minutes: number, values: SlateValues, pool: Player[], categories: string[], weights?: NightWeights): {
  player: NightPlayer
  explanation: ScoreExplanation | null
} {
  // The scorer needs positive MIN to count the game, including confirmed
  // sub-minute appearances whose box line rounded down to zero.
  const stats = line.stats.MIN > 0 ? line.stats : { ...line.stats, MIN: minutes }
  const explanation = explainGameLine(stats, pool, values.categories, values.reverse_categories)
  const zOf = new Map(explanation?.categories.map(c => [c.category, c.z]) ?? [])
  return {
    explanation,
    player: {
      line,
      z: explanation ? weightedNightZ(explanation, weights) : 0,
      lineup: lineupOf(line),
      minutes,
      stats: categories.map(category => statCell(line, category, zOf.get(category) ?? null, weightOf(weights, category))),
    },
  }
}

/**
 * Resolves a slate line's fantasy team to the league list: by ESPN's short
 * code first, then by name. A team the list does not know keeps the line's own.
 */
function teamResolver(teams: Team[]) {
  const byAbbrev = new Map<string, Team>()
  const byName = new Map<string, Team>()
  for (const team of teams) {
    if (team.abbrev) byAbbrev.set(team.abbrev, team)
    byName.set(team.team_name, team)
  }
  return (line: SlateLine): NightTeamRef => {
    const team = (line.fantasy_team ? byAbbrev.get(line.fantasy_team) : undefined)
      ?? (line.fantasy_team_name ? byName.get(line.fantasy_team_name) : undefined)
    if (team) return { key: `t${team.team_id}`, name: team.team_name, teamId: team.team_id }
    const name = line.fantasy_team_name || line.fantasy_team || 'Unknown team'
    return { key: `a${line.fantasy_team ?? name}`, name, teamId: null }
  }
}

/** Players under this many minutes start out hidden in By players, in the table and the graph. */
export const DEFAULT_MIN_MINUTES = 10

/** All players who got on the floor, independent of the team view’s filters. */
export function buildNightPlayerRows(values: SlateValues, seasonPlayers: Player[], teams: Team[], weights?: NightWeights): NightPlayerRow[] {
  const categories = orderCategories(values.categories)
  const resolve = teamResolver(teams)
  const hasOwner = (entry: { fantasy_team: string | null; fantasy_team_name?: string | null }) =>
    Boolean(entry.fantasy_team || entry.fantasy_team_name)
  // An unavailable ESPN roster is returned as an empty map. Older slate
  // responses may have ownership on the lines without including the map.
  const rosterAvailable = values.players.some(hasOwner) || Object.values(values.fantasy_players ?? {}).some(hasOwner)
  const played = values.players.flatMap(line => {
    const seconds = slatePlayedSeconds(line)
    if (line.game_status === 'scheduled' || !(seconds >= 1)) return []
    const context = values.fantasy_players?.[line.player_id]
    const owned = hasOwner(line) || Boolean(context && hasOwner(context))
    const team = line.fantasy_team || context?.fantasy_team || null
    const name = line.fantasy_team_name || context?.fantasy_team_name || null
    const merged = owned ? {
      ...line,
      fantasy_team: team || name,
      fantasy_team_name: name,
      lineup_slot: line.lineup_slot ?? context?.lineup_slot ?? null,
      started: line.started ?? context?.started ?? null,
    } : line
    return [{ line: merged, seconds, owned }]
  })
  const pool = slateReferencePool({
    ...values,
    players: played.map(({ line, seconds }) => line.stats.MIN > 0 ? line : { ...line, stats: { ...line.stats, MIN: seconds / 60 } }),
  }, seasonPlayers)
  return played.map(({ line, seconds, owned }) => {
    const usage = Number.parseFloat(line.usg ?? '')
    const { player, explanation } = scoreNightPlayer(line, seconds / 60, values, pool, categories, weights)
    return {
      ...player,
      explanation,
      fantasyTeam: owned ? resolve(line) : null,
      ownership: owned ? 'rostered' : rosterAvailable ? 'fa' : 'unknown',
      seconds,
      usage: Number.isFinite(usage) ? usage : null,
    }
  })
}

/** The same players with their Night Z under other weights. A stat's own Z does not change. */
export function reweighNightRows(rows: NightPlayerRow[], weights?: NightWeights): NightPlayerRow[] {
  return rows.map(row => (row.explanation ? { ...row, z: weightedNightZ(row.explanation, weights) } : row))
}

/** A category's box score number; null for a percentage without attempts. */
export function playerStatNumber(row: NightPlayerRow, category: string): number | null {
  const source = PERCENT_SOURCE[category]
  if (source) {
    const [made, attempts] = madeAttempts(row.line[source])
    return attempts > 0 ? made / attempts : null
  }
  const value = row.line.stats[category]
  return Number.isFinite(value) ? value : null
}

function playerSortValue(row: RankedNightPlayerRow, key: string, statView: NightPlayerStatView): string | number | null {
  switch (key) {
    case 'rank': return row.rank
    case 'player': return row.line.name
    case 'nightZ': return row.z
    case 'ownership': return row.fantasyTeam?.name ?? (row.ownership === 'fa' ? 'FA' : null)
    case 'minutes': return row.seconds
    case 'usage': return row.usage
    default: return statView === 'z' ? nightPlayerStatZ(row, row.stats.find(stat => stat.category === key)) : playerStatNumber(row, key)
  }
}

export function sortNightPlayerRows(rows: readonly NightPlayerRow[], filter: NightPlayerFilter, sort: { key: string; dir: 'asc' | 'desc' }, statView: NightPlayerStatView = 'stats'): RankedNightPlayerRow[] {
  const breakPercentageTies = statView === 'stats' && Object.hasOwn(PERCENT_SOURCE, sort.key)
  // Rank the selected group by Night Z, regardless of the visible sort.
  const ranked = rows
    .filter(row => {
      switch (filter) {
        case 'all': return true
        case 'fa': return row.ownership === 'fa'
        case 'rostered': return row.ownership === 'rostered'
        case 'starters': return row.ownership === 'rostered' && row.lineup === 'started'
      }
    })
    .sort((a, b) => byZ(a, b) || a.line.player_id.localeCompare(b.line.player_id) || a.line.game_id.localeCompare(b.line.game_id))
    .map((row, index) => ({ ...row, rank: index + 1 }))
  return ranked
    .map(row => ({ row, value: playerSortValue(row, sort.key, statView) }))
    .sort((a, b) => {
      if (a.value == null && b.value != null) return 1
      if (b.value == null && a.value != null) return -1
      const diff = typeof a.value === 'number' && typeof b.value === 'number' ? a.value - b.value
        : typeof a.value === 'string' && typeof b.value === 'string' ? a.value.localeCompare(b.value) : 0
      if (diff) return sort.dir === 'asc' ? diff : -diff
      if (breakPercentageTies && a.value != null && b.value != null) {
        // Equal shooting rates: keep the stronger category performance first in either direction.
        const categoryZ = (row: RankedNightPlayerRow) =>
          nightPlayerStatZ(row, row.stats.find(stat => stat.category === sort.key)) ?? -Infinity
        const aZ = categoryZ(a.row)
        const bZ = categoryZ(b.row)
        if (aZ !== bZ) return bZ - aZ
      }
      return a.row.rank - b.row.rank
    })
    .map(({ row }) => row)
}

/** The starters' mean Z in each category, before its weight. */
function teamStats(starters: NightPlayer[], categories: string[], reverseCategories: Set<string>, weights?: NightWeights): NightTeamStat[] {
  return categories.map((category, index) => {
    const scores = starters.flatMap(player => {
      const z = player.stats[index]?.z
      return z == null ? [] : [z]
    })
    return {
      category,
      label: CATEGORY_LABELS[category] ?? category,
      z: scores.length === 0 ? null : scores.reduce((sum, z) => sum + z, 0) / scores.length,
      weight: weightOf(weights, category),
      lowerIsBetter: reverseCategories.has(category),
    }
  })
}

/**
 * The night by fantasy team: every rostered player who logged minutes, with
 * the Night Z the Box Scores page gives the line and its category Z's, and the
 * teams ranked by the mean Night Z of the players they started.
 *
 * `weights` are the site's category weights: the Night Z, the team
 * averages and the ranks follow them, and each stat keeps its own Z. Left
 * out, every category counts at 1.
 */
export function buildFantasyNight(values: SlateValues, seasonPlayers: Player[], teams: Team[], weights?: NightWeights): FantasyNightBoard {
  const categories = orderCategories(values.categories)
  const reverseCategories = new Set(values.reverse_categories)
  const pool = slateReferencePool(values, seasonPlayers)
  const resolve = teamResolver(teams)

  const groups = new Map<string, { ref: NightTeamRef; players: NightPlayer[] }>()
  let playerCount = 0
  for (const line of values.players) {
    if (!line.fantasy_team && !line.fantasy_team_name) continue
    const minutes = line.stats.MIN ?? 0
    if (!(minutes > 0)) continue
    const { player } = scoreNightPlayer(line, minutes, values, pool, categories, weights)
    const ref = resolve(line)
    const group = groups.get(ref.key) ?? { ref, players: [] }
    group.players.push(player)
    groups.set(ref.key, group)
    playerCount += 1
  }

  // The ranks follow the starters' exact average; `avg` is rounded for display
  // only. Ranking on the rounded number made two teams 0.006 apart "tied" and
  // put the lower one first, while the Daily Recap named the higher one.
  const exactAvg = new Map<NightTeam, number>()
  const built: NightTeam[] = [...groups.values()].map(({ ref, players }) => {
    const starters = players.filter(p => p.lineup === 'started').sort(byZ)
    const bench = players.filter(p => p.lineup !== 'started').sort(byZ)
    const team: NightTeam = {
      ...ref,
      rank: null,
      tied: false,
      last: false,
      avg: mean(starters.map(p => p.z)),
      benchAvg: mean(bench.map(p => p.z)),
      stats: teamStats(starters, categories, reverseCategories, weights),
      starterTotals: slateCategoryTotals(starters.map(p => p.line.stats), categories),
      starters,
      bench,
    }
    const exact = rawMean(starters.map(p => p.z))
    if (exact != null) exactAvg.set(team, exact)
    return team
  })

  const exactOf = (team: NightTeam) => exactAvg.get(team) as number
  const ranked = built
    .filter(team => exactAvg.has(team))
    .sort((a, b) => compareAverages(exactOf(a), exactOf(b)) || b.starters.length - a.starters.length || a.name.localeCompare(b.name))
  for (const team of ranked) {
    team.rank = 1 + ranked.filter(other => exactOf(other) > exactOf(team) + TIE_EPSILON).length
  }
  const lowest = ranked.length ? ranked[ranked.length - 1].rank : null
  for (const team of ranked) {
    team.tied = ranked.some(other => other !== team && other.rank === team.rank)
    team.last = lowest != null && lowest > 1 && team.rank === lowest
  }
  const benchOnly = built
    .filter(team => team.avg == null)
    .sort((a, b) => (b.benchAvg ?? 0) - (a.benchAvg ?? 0) || a.name.localeCompare(b.name))

  const allTeams: NightTeamRef[] = teams.map(team => ({ key: `t${team.team_id}`, name: team.team_name, teamId: team.team_id }))
  for (const { ref } of groups.values()) {
    if (!allTeams.some(team => team.key === ref.key)) allTeams.push(ref)
  }
  const idle = allTeams.filter(team => !groups.has(team.key))

  return {
    teams: [...ranked, ...benchOnly],
    idle,
    allTeams,
    rankedCount: ranked.length,
    playerCount,
    categories,
  }
}

/** A rostered line that logged minutes: one Fantasy Night counts. */
function onTheFloor(line: SlateLine): boolean {
  return !!(line.fantasy_team || line.fantasy_team_name) && (line.stats.MIN ?? 0) > 0
}

/**
 * The night as far as finished games go: the lines of games still being
 * played are left out, so no team is measured on half a game.
 */
export function finishedGamesOnly(values: SlateValues): SlateValues {
  return { ...values, players: values.players.filter(line => line.game_status === 'final') }
}

/**
 * The finished-games night, with each team's players still in a game put
 * back as `playing`: on show, but out of the average and the ranks. A team
 * whose only players are still playing joins unranked, after the rest.
 * `full` is the same night built from every line.
 */
export function withPlayersInProgress(night: FantasyNightBoard, full: FantasyNightBoard): FantasyNightBoard {
  const playing = new Map<string, NightPlayer[]>()
  for (const team of full.teams) {
    const lines = [...team.starters, ...team.bench].filter(player => player.line.game_status !== 'final')
    if (lines.length > 0) playing.set(team.key, lines)
  }
  if (playing.size === 0) return night
  const known = new Set(night.teams.map(team => team.key))
  const joining: NightTeam[] = full.teams
    .filter(team => !known.has(team.key) && playing.has(team.key))
    .map(team => ({
      key: team.key,
      name: team.name,
      teamId: team.teamId,
      rank: null,
      tied: false,
      last: false,
      avg: null,
      benchAvg: null,
      stats: [],
      starterTotals: null,
      starters: [],
      bench: [],
    }))
  const teams = [...night.teams, ...joining].map(team =>
    playing.has(team.key) ? { ...team, playing: playing.get(team.key) } : team)
  const joined = new Set(joining.map(team => team.key))
  return { ...night, teams, idle: night.idle.filter(team => !joined.has(team.key)) }
}

/** Rostered players on the floor in a game that has not finished. */
export function playersStillPlaying(values: SlateValues): number {
  return values.players.filter(line => line.game_status !== 'final' && onTheFloor(line)).length
}

/** Higher average first; averages within TIE_EPSILON compare equal. */
export function compareAverages(a: number, b: number): number {
  return Math.abs(a - b) <= TIE_EPSILON ? 0 : b - a
}

/** "+1.23", "−0.40", "0.00" (a true minus sign, as the design sets it). */
export function formatNightZ(z: number): string {
  const text = Math.abs(z).toFixed(2)
  if (Number(text) === 0) return '0.00'
  return `${z > 0 ? '+' : '−'}${text}`
}

/** A category Z in a narrow cell: one decimal from ±10. */
export function formatCategoryZ(z: number): string {
  const size = Math.abs(z)
  const text = size >= 10 ? size.toFixed(1) : size.toFixed(2)
  if (Number(text) === 0) return '0.00'
  return `${z > 0 ? '+' : '−'}${text}`
}

export type NightTone = 'great' | 'good' | 'even' | 'poor' | 'awful'

/** Night Z in five steps: ≥ +2, ≥ +0.5, within 0.5, > −2, the rest. */
export function nightTone(z: number): NightTone {
  if (z >= 2) return 'great'
  if (z >= 0.5) return 'good'
  if (z > -0.5) return 'even'
  if (z > -2) return 'poor'
  return 'awful'
}

export type CategoryTone = 'great' | 'up' | 'flat' | 'down' | 'awful'

/** A category cell's shade: green from +0.5, deeper from +2; red likewise below zero. */
export function categoryTone(z: number | null): CategoryTone {
  if (z == null) return 'flat'
  if (z >= 2) return 'great'
  if (z >= 0.5) return 'up'
  if (z <= -2) return 'awful'
  if (z <= -0.5) return 'down'
  return 'flat'
}

/** Teams the filter keeps. `hidden` holds the keys the user unticked. */
export function visibleTeams(board: FantasyNightBoard, hidden: readonly string[], startersOnly: boolean): NightTeam[] {
  const off = new Set(hidden)
  return board.teams.filter(team => !off.has(team.key) && (
    !startersOnly || team.starters.length > 0 || !!team.playing?.some(player => player.lineup === 'started')
  ))
}

/** The message that goes with the poster: the night, best and worst starters, the link. */
export function fantasyNightMessage(dateLabel: string, teams: NightTeam[], url: string): string {
  const ranked = teams.filter(team => team.avg != null)
  const best = ranked[0]
  const worst = ranked.length > 1 ? ranked[ranked.length - 1] : undefined
  return [
    `🏀 *Fantasy Night* · ${dateLabel}`,
    best ? `🏆 Best starters: *${best.name}* (${formatNightZ(best.avg as number)})` : null,
    worst ? `🧊 Worst starters: *${worst.name}* (${formatNightZ(worst.avg as number)})` : null,
    `🔗 ${url}`,
  ].filter(Boolean).join('\n')
}

/** "All teams", one team's name, or "5 of 12 teams". */
export function teamFilterLabel(options: NightTeamRef[], hidden: readonly string[]): string {
  const off = new Set(hidden)
  const shown = options.filter(option => !off.has(option.key))
  if (shown.length === options.length) return 'All teams'
  if (shown.length === 0) return 'No teams'
  if (shown.length === 1) return shown[0].name
  return `${shown.length} of ${options.length} teams`
}

/** Ticks or unticks one team. `hidden` holds the unticked keys, so a new team starts ticked. */
export function toggleHiddenTeam(hidden: readonly string[], key: string): string[] {
  return hidden.includes(key) ? hidden.filter(k => k !== key) : [...hidden, key]
}

/** "N. Jokić": short enough for a chip, and two Williamses stay apart. */
export function chipName(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length < 2) return name
  const suffix = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i
  const last = parts.length > 2 && suffix.test(parts[parts.length - 1]) ? parts.slice(-2).join(' ') : parts[parts.length - 1]
  return `${parts[0][0]}. ${last}`
}
