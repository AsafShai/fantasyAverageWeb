import type { Player, PlayerStats } from '../types/api'

// A category code as used across the app (e.g. "FG%", "PTS", "TO") — this
// league's actual scoring categories, not a fixed set. Falls back to
// DEFAULT_CATEGORIES (the historical 8) wherever a definitive list from the
// API isn't available yet (e.g. before the first response lands).
export type RankingCategory = string

export const DEFAULT_CATEGORIES: RankingCategory[] = ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS']

export const PERCENTAGE_CATEGORIES = new Set(['FG%', 'FT%'])

const EMPTY_REVERSE: Set<RankingCategory> = new Set()

// Percentage categories need a paired "attempts" quantity to compute a
// makes-weighted z-score (see pctImpactArray) — FG%/FT% are the only two
// ESPN scores this way, so this pairing is inherent to the stat, not a
// hardcoded category set.
const ATTEMPT_KEY: Record<string, 'fga' | 'fta'> = { 'FG%': 'fga', 'FT%': 'fta' }

// Category codes that still have a dedicated PlayerStats field, used as a
// fallback when a player's generic `stats.stats` dict doesn't carry a given
// category (e.g. an older cached response, or a test fixture that only sets
// the fixed fields).
const FIXED_FIELD_KEY: Partial<Record<string, keyof PlayerStats>> = {
  'FG%': 'fg_percentage',
  'FT%': 'ft_percentage',
  '3PM': 'three_pm',
  AST: 'ast',
  REB: 'reb',
  STL: 'stl',
  BLK: 'blk',
  PTS: 'pts',
  FGM: 'fgm',
  FGA: 'fga',
  FTM: 'ftm',
  FTA: 'fta',
}

export const CATEGORY_LABELS: Record<string, string> = {
  'FG%': 'FG%',
  'FT%': 'FT%',
  '3PM': '3PM',
  AST: 'AST',
  REB: 'REB',
  STL: 'STL',
  BLK: 'BLK',
  PTS: 'PTS',
  TO: 'TO',
}

export interface RankingsConfig {
  calcMode: 'totals' | 'per_game'
  minGp: number
  minMin: number
  position: string | null
  /** Phone: any-of several positions (empty/absent = no filter). */
  positions?: string[]
  weights: Record<RankingCategory, number>
}

/** Saved weights plus weight 1 for any league category the save does not mention. */
export function effectiveRankingWeights(
  categories: readonly RankingCategory[],
  saved: Record<RankingCategory, number>,
): Record<RankingCategory, number> {
  if (categories.every(cat => cat in saved)) return saved
  const merged = { ...saved }
  for (const cat of categories) {
    if (!(cat in merged)) merged[cat] = 1
  }
  return merged
}

/** True when any category is not the equal-weight default of 1. */
export function weightsDifferFromEven(
  categories: readonly RankingCategory[],
  weights: Record<string, number>,
): boolean {
  return categories.some(cat => (weights[cat] ?? 1) !== 1)
}

/** True when a player's positions satisfy the single `position` and any-of `positions` filters. */
export function matchesPositionFilter(playerPositions: string[], position: string | null, positions?: string[]): boolean {
  if (position !== null && !playerPositions.includes(position)) return false
  return !positions?.length || positions.some(p => playerPositions.includes(p))
}

export interface RankedPlayer {
  player: Player
  zScores: Record<RankingCategory, number>
  totalZ: number
}

function rawCatValue(player: Player, cat: RankingCategory): number {
  const fromGeneric = player.stats.stats?.[cat]
  if (fromGeneric !== undefined) return fromGeneric
  const fixedKey = FIXED_FIELD_KEY[cat]
  return fixedKey ? (player.stats[fixedKey] as number) : 0
}

function getCatValue(player: Player, cat: RankingCategory, calcMode: 'totals' | 'per_game'): number {
  const gp = Math.max(player.stats.gp, 1)
  const raw = rawCatValue(player, cat)
  return calcMode === 'per_game' && !PERCENTAGE_CATEGORIES.has(cat) ? raw / gp : raw
}

function pctImpactArray(pool: Player[], cat: RankingCategory, calcMode: 'totals' | 'per_game'): number[] {
  const attemptKey = ATTEMPT_KEY[cat] ?? 'fga'
  const poolMean = pool.reduce((s, p) => s + rawCatValue(p, cat), 0) / pool.length
  return pool.map(p => {
    const gp = Math.max(p.stats.gp, 1)
    const attempts = calcMode === 'per_game' ? p.stats[attemptKey] / gp : p.stats[attemptKey]
    return (rawCatValue(p, cat) - poolMean) * attempts
  })
}

function meanStdev(values: number[]): { mean: number; stdev: number } {
  const mean = values.reduce((s, v) => s + v, 0) / values.length
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length
  return { mean, stdev: Math.sqrt(variance) }
}

function zScoreArray(values: number[]): number[] {
  if (values.length === 0) return []
  const { mean, stdev } = meanStdev(values)
  return values.map(v => (stdev === 0 ? 0 : (v - mean) / stdev))
}

// A reverse-scored category (e.g. TO) is better when the raw value is lower,
// so its z-scores are negated: the sign convention everywhere downstream
// (green/positive = good, and totalZ as a plain weighted sum) then holds for
// every category without each call site knowing which is which.
function categoryZArrays(pool: Player[], categories: RankingCategory[], calcMode: 'totals' | 'per_game',
                         reverseCategories: Set<RankingCategory> = EMPTY_REVERSE): number[][] {
  return categories.map(cat => {
    const z = PERCENTAGE_CATEGORIES.has(cat)
      ? zScoreArray(pctImpactArray(pool, cat, calcMode))
      : zScoreArray(pool.map(p => getCatValue(p, cat, calcMode)))
    return reverseCategories.has(cat) ? z.map(v => -v) : z
  })
}

export function computePlayerRankings(players: Player[], config: RankingsConfig, categories: RankingCategory[] = DEFAULT_CATEGORIES,
                                      reverseCategories: Set<RankingCategory> = EMPTY_REVERSE): RankedPlayer[] {
  const { calcMode, minGp, minMin, position, positions, weights } = config

  const filtered = players.filter(p =>
    p.stats.gp >= minGp &&
    (p.stats.gp > 0 ? p.stats.minutes / p.stats.gp : 0) >= minMin &&
    matchesPositionFilter(p.positions, position, positions)
  )

  if (filtered.length === 0) return []

  let referencePool: Player[]
  if (filtered.length >= 300) {
    const pass1CatZs = categoryZArrays(filtered, categories, calcMode, reverseCategories)
    const pass1Z = filtered.map((_, i) => categories.reduce((sum, cat, ci) => sum + pass1CatZs[ci][i] * weights[cat], 0) / categories.length)
    referencePool = filtered
      .map((p, i) => ({ p, z: pass1Z[i] }))
      .sort((a, b) => b.z - a.z)
      .slice(0, 300)
      .map(x => x.p)
  } else {
    referencePool = filtered
  }

  const catZs = categoryZArrays(referencePool, categories, calcMode, reverseCategories)

  return referencePool
    .map((p, i) => {
      const zScores = Object.fromEntries(
        categories.map((cat, ci) => [cat, catZs[ci][i]])
      ) as Record<RankingCategory, number>
      const totalZ = categories.reduce((sum, cat) => sum + zScores[cat] * weights[cat], 0) / categories.length
      return { player: p, zScores, totalZ }
    })
    .sort((a, b) => b.totalZ - a.totalZ)
}

export function getRawValue(player: Player, cat: RankingCategory, displayMode: 'totals' | 'per_game'): number {
  return getCatValue(player, cat, displayMode)
}

// A pool's mean and spread per category are worked out once per pool and
// settings, then reused for every player scored against it.
type PoolScorer = (player: Player) => Record<RankingCategory, number>
const scorerCache = new WeakMap<Player[], Map<string, PoolScorer>>()

function poolScorer(referencePool: Player[], calcMode: 'totals' | 'per_game', categories: RankingCategory[],
                    reverseCategories: Set<RankingCategory>): PoolScorer {
  const key = JSON.stringify([calcMode, categories, [...reverseCategories]])
  let byKey = scorerCache.get(referencePool)
  if (!byKey) scorerCache.set(referencePool, byKey = new Map())
  let scorer = byKey.get(key)
  if (!scorer) byKey.set(key, scorer = buildPoolScorer(referencePool, calcMode, categories, reverseCategories))
  return scorer
}

function buildPoolScorer(referencePool: Player[], calcMode: 'totals' | 'per_game', categories: RankingCategory[],
                         reverseCategories: Set<RankingCategory>): PoolScorer {
  const stats = categories.map(cat => {
    const sign = reverseCategories.has(cat) ? -1 : 1
    if (PERCENTAGE_CATEGORIES.has(cat)) {
      const poolMean = referencePool.reduce((s, p) => s + rawCatValue(p, cat), 0) / referencePool.length
      return { cat, sign, poolMean, attemptKey: ATTEMPT_KEY[cat] ?? 'fga', ...meanStdev(pctImpactArray(referencePool, cat, calcMode)) }
    }
    return { cat, sign, poolMean: null, attemptKey: null, ...meanStdev(referencePool.map(p => getCatValue(p, cat, calcMode))) }
  })
  return player => Object.fromEntries(stats.map(({ cat, sign, poolMean, attemptKey, mean, stdev }) => {
    if (poolMean != null && attemptKey != null) {
      const gp = Math.max(player.stats.gp, 1)
      const attempts = calcMode === 'per_game' ? player.stats[attemptKey] / gp : player.stats[attemptKey]
      const playerImpact = (rawCatValue(player, cat) - poolMean) * attempts
      return [cat, stdev === 0 ? 0 : sign * (playerImpact - mean) / stdev] as const
    }
    const playerValue = getCatValue(player, cat, calcMode)
    return [cat, stdev === 0 ? 0 : sign * (playerValue - mean) / stdev] as const
  })) as Record<RankingCategory, number>
}

// Per-category z-scores for a player outside a ranking's referencePool (e.g.
// below the minGp cutoff, or past the top-300 cut), measured against that same
// pool's mean/stdev so they're directly comparable to the pool's own z-scores.
export function categoryZAgainstPool(player: Player, referencePool: Player[], calcMode: 'totals' | 'per_game', categories: RankingCategory[] = DEFAULT_CATEGORIES,
                                     reverseCategories: Set<RankingCategory> = EMPTY_REVERSE): Record<RankingCategory, number> {
  return poolScorer(referencePool, calcMode, categories, reverseCategories)(player)
}

// Scores a player outside a ranking's referencePool against that same pool,
// so the number is directly comparable to the totalZ values
// computePlayerRankings produced for it.
export function scoreAgainstPool(player: Player, referencePool: Player[], calcMode: 'totals' | 'per_game', weights: Record<RankingCategory, number>, categories: RankingCategory[] = DEFAULT_CATEGORIES,
                                 reverseCategories: Set<RankingCategory> = EMPTY_REVERSE): number {
  const zScores = categoryZAgainstPool(player, referencePool, calcMode, categories, reverseCategories)
  return categories.reduce((sum, cat) => sum + zScores[cat] * weights[cat], 0) / categories.length
}

export interface CategoryZBreakdown {
  category: RankingCategory
  /** Category z with the same sign scoreAgainstPool uses. Positive is better. */
  z: number
  reversed: boolean
  kind: 'counting' | 'percentage'
  /** Counting: the per-game number. Percentage: the rate, 0 to 1. */
  playerValue: number
  /** Season per-game average, or the season percentage. */
  poolMean: number
  made: number | null
  attempts: number | null
}

export interface ScoreExplanation {
  totalZ: number
  categories: CategoryZBreakdown[]
}

/** The category lines behind scoreAgainstPool, so a breakdown adds up to that total. */
export function explainScoreAgainstPool(player: Player, referencePool: Player[], calcMode: 'totals' | 'per_game', weights: Record<RankingCategory, number>, categories: RankingCategory[] = DEFAULT_CATEGORIES,
                                        reverseCategories: Set<RankingCategory> = EMPTY_REVERSE): ScoreExplanation | null {
  if (referencePool.length === 0 || categories.length === 0) return null
  const zScores = categoryZAgainstPool(player, referencePool, calcMode, categories, reverseCategories)
  const weightOf = (cat: RankingCategory) => weights[cat] ?? 1
  const lines = categories.map(cat => {
    const reversed = reverseCategories.has(cat)
    const z = (zScores[cat] ?? 0) * weightOf(cat)
    if (PERCENTAGE_CATEGORIES.has(cat)) {
      const attemptKey = ATTEMPT_KEY[cat] ?? 'fga'
      const madeKey = attemptKey === 'fga' ? 'fgm' : 'ftm'
      const poolMean = referencePool.reduce((sum, entry) => sum + rawCatValue(entry, cat), 0) / referencePool.length
      return {
        category: cat,
        z,
        reversed,
        kind: 'percentage' as const,
        playerValue: rawCatValue(player, cat),
        poolMean,
        made: player.stats[madeKey] ?? 0,
        attempts: player.stats[attemptKey] ?? 0,
      }
    }
    const poolMean = referencePool.reduce((sum, entry) => sum + getCatValue(entry, cat, calcMode), 0) / referencePool.length
    return {
      category: cat,
      z,
      reversed,
      kind: 'counting' as const,
      playerValue: getCatValue(player, cat, calcMode),
      poolMean,
      made: null,
      attempts: null,
    }
  })
  const totalZ = lines.reduce((sum, line) => sum + line.z, 0) / categories.length
  return { totalZ, categories: lines }
}

/** Per-game value ranks for everyone with GP > 0, as Player Rankings ranks them (minGp 0). Every category at 1 unless given `savedWeights`. */
export function buildPerGameValueRanksByPlayerId(
  players: Player[],
  categories: RankingCategory[] = DEFAULT_CATEGORIES,
  reverseCategories: Set<RankingCategory> = EMPTY_REVERSE,
  savedWeights: Record<RankingCategory, number> = {},
): Map<number, { rank: number; totalZ: number }> {
  const { available } = partitionByDataAvailability(players)
  const weights = effectiveRankingWeights(categories, savedWeights)
  const ranked = computePlayerRankings(
    available,
    { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights },
    categories,
    reverseCategories,
  )
  const referencePool = ranked.map((r) => r.player)
  const zByName = new Map(ranked.map((r) => [r.player.player_name, r.totalZ]))
  const fullyRanked = available
    .filter((p) => p.stats.gp > 0)
    .map((p) => ({
      player: p,
      totalZ:
        zByName.get(p.player_name) ??
        scoreAgainstPool(p, referencePool, 'per_game', weights, categories, reverseCategories),
    }))
    .sort((a, b) => b.totalZ - a.totalZ)

  const map = new Map<number, { rank: number; totalZ: number }>()
  fullyRanked.forEach((row, i) => {
    const id = row.player.player_id
    if (id != null) map.set(id, { rank: i + 1, totalZ: row.totalZ })
  })
  return map
}

export interface PlayerRankSummary {
  /** 1-based overall rank, or null when the player falls outside the ranked pool. */
  rank: number | null
  /** How many players were ranked (the reference pool size). */
  poolSize: number
  totalZ: number
  zScores: Record<RankingCategory, number>
  /** 1-based rank among ranked players sharing each of this player's positions. */
  positionRanks: { position: string; rank: number }[]
}

// One player's place in the Player Rankings page's view (per-game, no
// filters, the given category weights; equal by default), so a profile shows
// the same rank/Z that page shows. Computed from the players list the caller
// already has.
export function getPlayerRankSummary(players: Player[], playerId: number, categories: RankingCategory[] = DEFAULT_CATEGORIES,
                                     reverseCategories: Set<RankingCategory> = EMPTY_REVERSE,
                                     savedWeights?: Record<RankingCategory, number>): PlayerRankSummary | null {
  const available = partitionByDataAvailability(players).available
  const target = available.find(p => p.player_id === playerId)
  if (!target || target.stats.gp <= 0) return null

  const weights = savedWeights
    ? effectiveRankingWeights(categories, savedWeights)
    : Object.fromEntries(categories.map(c => [c, 1])) as Record<RankingCategory, number>
  const config: RankingsConfig = { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights }
  const ranked = computePlayerRankings(available, config, categories, reverseCategories)
  if (ranked.length === 0) return null

  const idx = ranked.findIndex(r => r.player.player_id === playerId)
  if (idx >= 0) {
    const positionRanks = target.positions.map(position => ({
      position,
      rank: ranked.slice(0, idx + 1).filter(r => r.player.positions.includes(position)).length,
    }))
    return { rank: idx + 1, poolSize: ranked.length, totalZ: ranked[idx].totalZ, zScores: ranked[idx].zScores, positionRanks }
  }

  const pool = ranked.map(r => r.player)
  const zScores = categoryZAgainstPool(target, pool, 'per_game', categories, reverseCategories)
  const totalZ = categories.reduce((sum, cat) => sum + zScores[cat] * weights[cat], 0) / categories.length
  return { rank: null, poolSize: ranked.length, totalZ, zScores, positionRanks: [] }
}

export interface DataAvailabilityPartition {
  available: Player[]
  excluded: Player[]
}

export function partitionByDataAvailability(players: Player[]): DataAvailabilityPartition {
  const available: Player[] = []
  const excluded: Player[] = []
  for (const p of players) {
    if (p.has_data === false) excluded.push(p)
    else available.push(p)
  }
  return { available, excluded }
}

const seasonPoolCache = new WeakMap<Player[], Map<string, Player[]>>()

/**
 * The pool one game's line is scored against wherever a single night is shown
 * (box scores, the game log, the Daily Recap): the top of the season's per-game
 * ranking (equal weights, no filters) among players who have played. A night's
 * Z then does not depend on who else played that night.
 *
 * Empty while fewer than two players have played: there is nothing to measure
 * against yet. Worked out once per loaded list and reused.
 */
export function seasonReferencePool(seasonPlayers: Player[], categories: RankingCategory[] = DEFAULT_CATEGORIES,
                                    reverseCategories: Set<RankingCategory> = EMPTY_REVERSE): Player[] {
  const key = JSON.stringify([categories, [...reverseCategories]])
  let byKey = seasonPoolCache.get(seasonPlayers)
  if (!byKey) seasonPoolCache.set(seasonPlayers, byKey = new Map())
  let pool = byKey.get(key)
  if (!pool) {
    const played = partitionByDataAvailability(seasonPlayers).available.filter(p => p.stats.gp > 0)
    if (played.length < 2) pool = []
    else {
      const weights = Object.fromEntries(categories.map(cat => [cat, 1])) as Record<RankingCategory, number>
      const config: RankingsConfig = { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights }
      pool = computePlayerRankings(played, config, categories, reverseCategories).map(r => r.player)
    }
    byKey.set(key, pool)
  }
  return pool
}
