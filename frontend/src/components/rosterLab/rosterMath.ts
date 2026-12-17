import type { Player } from '../../types/api'
import {
  categoryZAgainstPool,
  computePlayerRankings,
  getRawValue,
  DEFAULT_CATEGORIES,
  PERCENTAGE_CATEGORIES,
  type RankingCategory,
} from '../../utils/playerRankings'

/** A roster's numbers as one line for the whole roster, or as its average player. */
export type RosterMode = 'total' | 'per_player'

export const DEFAULT_ROSTER_SIZE = 10

export const playerKey = (player: Pick<Player, 'player_id' | 'player_name'>) =>
  player.player_id != null ? `id:${player.player_id}` : `name:${player.player_name}`

/** A player scored the way Player Rankings scores (per game; equal weights unless given). */
export interface ScoredPlayer {
  key: string
  player: Player
  /** Place among every player with a game in the period, 1 = best. */
  rank: number
  totalZ: number
  zScores: Record<RankingCategory, number>
}

/** Every player with a game in the period, best first. */
export function scorePlayers(
  players: Player[],
  categories: RankingCategory[] = DEFAULT_CATEGORIES,
  reverseCategories: Set<RankingCategory> = new Set(),
  savedWeights: Record<RankingCategory, number> = {},
): ScoredPlayer[] {
  const pool = players.filter(p => p.has_data !== false && p.stats.gp > 0)
  const weights = Object.fromEntries(categories.map(c => [c, savedWeights[c] ?? 1]))
  const ranked = computePlayerRankings(
    pool, { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights }, categories, reverseCategories,
  )
  const referencePool = ranked.map(r => r.player)
  const inPool = new Set(referencePool.map(playerKey))
  // Past the top-300 cut: scored against the same pool, so the numbers compare.
  const rest = pool.filter(p => !inPool.has(playerKey(p))).map(player => {
    const zScores = categoryZAgainstPool(player, referencePool, 'per_game', categories, reverseCategories)
    const totalZ = categories.reduce((sum, cat) => sum + zScores[cat] * weights[cat], 0) / categories.length
    return { player, zScores, totalZ }
  })
  return [...ranked, ...rest]
    .sort((a, b) => b.totalZ - a.totalZ)
    .map((r, i) => ({ key: playerKey(r.player), player: r.player, rank: i + 1, totalZ: r.totalZ, zScores: r.zScores }))
}

/** A fantasy team's best `size` players. `scored` is already best first. */
export function topOfTeam(scored: ScoredPlayer[], teamId: number, size: number): ScoredPlayer[] {
  return scored.filter(s => s.player.status === 'ONTEAM' && s.player.team_id === teamId).slice(0, size)
}

export interface CategoryLine {
  /** Per-game number: the roster's sum (or its average player's); a percentage is makes over attempts. */
  value: number
  z: number
}

export interface RosterSummary {
  size: number
  lines: Record<RankingCategory, CategoryLine>
  totalZ: number
}

const MAKES_ATTEMPTS: Record<string, ['fgm' | 'ftm', 'fga' | 'fta']> = {
  'FG%': ['fgm', 'fga'],
  'FT%': ['ftm', 'fta'],
}

function categoryValue(players: ScoredPlayer[], cat: RankingCategory, mode: RosterMode): number {
  if (players.length === 0) return 0
  if (PERCENTAGE_CATEGORIES.has(cat)) {
    const [makesKey, attemptsKey] = MAKES_ATTEMPTS[cat] ?? MAKES_ATTEMPTS['FG%']
    let makes = 0
    let attempts = 0
    for (const { player } of players) {
      const gp = Math.max(player.stats.gp, 1)
      makes += player.stats[makesKey] / gp
      attempts += player.stats[attemptsKey] / gp
    }
    return attempts > 0 ? makes / attempts : 0
  }
  const sum = players.reduce((s, { player }) => s + getRawValue(player, cat, 'per_game'), 0)
  return mode === 'per_player' ? sum / players.length : sum
}

/** A roster's line: per-game value and z per category, and the z over all of them. */
export function summarizeRoster(
  players: ScoredPlayer[],
  categories: RankingCategory[] = DEFAULT_CATEGORIES,
  mode: RosterMode = 'total',
): RosterSummary {
  const divide = mode === 'per_player' && players.length > 0 ? players.length : 1
  const lines = Object.fromEntries(categories.map(cat => [cat, {
    value: categoryValue(players, cat, mode),
    z: players.reduce((s, p) => s + (p.zScores[cat] ?? 0), 0) / divide,
  }])) as Record<RankingCategory, CategoryLine>
  const totalZ = players.reduce((s, p) => s + p.totalZ, 0) / divide
  return { size: players.length, lines, totalZ }
}

export interface LeagueBaseline {
  teamId: number
  summary: RosterSummary
}

/** Each fantasy team's best `size` players, summed up: what a roster is placed against. */
export function leagueBaselines(
  scored: ScoredPlayer[],
  teamIds: number[],
  size: number,
  categories: RankingCategory[] = DEFAULT_CATEGORIES,
  mode: RosterMode = 'total',
): LeagueBaseline[] {
  return teamIds.map(teamId => ({ teamId, summary: summarizeRoster(topOfTeam(scored, teamId, size), categories, mode) }))
}

export interface LeaguePlace {
  rank: number
  of: number
}

/**
 * Where the roster would stand in a category among the league's teams. The
 * team the roster was built from steps aside, so it is not placed against itself.
 */
export function leaguePlace(
  summary: RosterSummary,
  baselines: LeagueBaseline[],
  cat: RankingCategory | 'total',
  fromTeamId: number | null,
  reverseCategories: Set<RankingCategory> = new Set(),
): LeaguePlace {
  const others = baselines.filter(b => b.teamId !== fromTeamId)
  const pick = (s: RosterSummary) => {
    if (cat === 'total') return s.totalZ
    return reverseCategories.has(cat) ? -s.lines[cat].value : s.lines[cat].value
  }
  const mine = pick(summary)
  return { rank: 1 + others.filter(b => pick(b.summary) > mine).length, of: others.length + 1 }
}

/** Index of the best roster in a category, or null when the top is shared. */
export function categoryLeader(
  summaries: RosterSummary[],
  cat: RankingCategory | 'total',
  reverseCategories: Set<RankingCategory> = new Set(),
): number | null {
  if (summaries.length < 2) return null
  const values = summaries.map(s => {
    if (cat === 'total') return s.totalZ
    return reverseCategories.has(cat) ? -s.lines[cat].value : s.lines[cat].value
  })
  const best = Math.max(...values)
  const leaders = values.flatMap((v, i) => (v === best ? [i] : []))
  return leaders.length === 1 ? leaders[0] : null
}

/** How many categories each roster leads outright. */
export function categoriesLed(
  summaries: RosterSummary[],
  categories: RankingCategory[],
  reverseCategories: Set<RankingCategory> = new Set(),
): number[] {
  const led = summaries.map(() => 0)
  for (const cat of categories) {
    const leader = categoryLeader(summaries, cat, reverseCategories)
    if (leader != null) led[leader] += 1
  }
  return led
}

/** How far apart the league's teams are in each category (standard deviation of their numbers). */
export function leagueSpread(baselines: LeagueBaseline[], categories: RankingCategory[]): Record<RankingCategory, number> {
  return Object.fromEntries(categories.map(cat => {
    const values = baselines.map(b => b.summary.lines[cat].value)
    if (values.length === 0) return [cat, 0]
    const mean = values.reduce((s, v) => s + v, 0) / values.length
    return [cat, Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length)]
  })) as Record<RankingCategory, number>
}

export interface CategoryMove {
  cat: RankingCategory
  /** After minus before, in the category's own unit. */
  delta: number
  /** The same change in league spreads, signed so that positive is better (a reverse category flips). */
  score: number
}

export interface RosterImpact {
  totalZ: number
  moves: CategoryMove[]
}

/** What a change does to a roster: the move in every category and in the overall Z. */
export function rosterImpact(
  before: RosterSummary,
  after: RosterSummary,
  categories: RankingCategory[],
  spread: Record<RankingCategory, number>,
  reverseCategories: Set<RankingCategory> = new Set(),
): RosterImpact {
  const moves = categories.map(cat => {
    const delta = after.lines[cat].value - before.lines[cat].value
    const better = reverseCategories.has(cat) ? -delta : delta
    const width = spread[cat] ?? 0
    return { cat, delta, score: width > 0 ? better / width : Math.sign(better) }
  })
  return { totalZ: after.totalZ - before.totalZ, moves }
}

/** The categories a change moves the most, largest first; moves too small to matter are left out. */
export function biggestMoves(impact: RosterImpact, count = 2, floor = 0.05): CategoryMove[] {
  return impact.moves
    .filter(m => Math.abs(m.score) >= floor)
    .sort((a, b) => Math.abs(b.score) - Math.abs(a.score))
    .slice(0, count)
}
