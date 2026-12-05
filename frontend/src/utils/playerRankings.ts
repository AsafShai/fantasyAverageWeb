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

function passesFilters(p: Player, config: RankingsConfig): boolean {
  return p.stats.gp >= config.minGp &&
    (p.stats.gp > 0 ? p.stats.minutes / p.stats.gp : 0) >= config.minMin &&
    matchesPositionFilter(p.positions, config.position, config.positions)
}

/** The players a ranking measures against: the top 300 of a first pass, or all of them when fewer. */
function topPool(filtered: Player[], config: RankingsConfig, categories: RankingCategory[], reverseCategories: Set<RankingCategory>): Player[] {
  if (filtered.length < 300) return filtered
  const { calcMode, weights } = config
  const pass1CatZs = categoryZArrays(filtered, categories, calcMode, reverseCategories)
  const pass1Z = filtered.map((_, i) => categories.reduce((sum, cat, ci) => sum + pass1CatZs[ci][i] * weights[cat], 0) / categories.length)
  return filtered
    .map((p, i) => ({ p, z: pass1Z[i] }))
    .sort((a, b) => b.z - a.z)
    .slice(0, 300)
    .map(x => x.p)
}

// The season's pool is the same for every page and every period, so it is
// worked out once per loaded season list and settings, then reused.
const seasonPoolCache = new WeakMap<Player[], Map<string, Player[]>>()

function seasonPool(seasonPlayers: Player[], config: RankingsConfig, categories: RankingCategory[], reverseCategories: Set<RankingCategory>): Player[] {
  const key = JSON.stringify([config.minGp, config.minMin, config.position, config.positions ?? [], categories.map(cat => config.weights[cat]), categories, [...reverseCategories]])
  let byKey = seasonPoolCache.get(seasonPlayers)
  if (!byKey) seasonPoolCache.set(seasonPlayers, byKey = new Map())
  let pool = byKey.get(key)
  if (!pool) {
    // The same players the season view ranks, so its pool is this one exactly.
    const season = seasonPlayers.filter(p => p.has_data !== false && passesFilters(p, config))
    byKey.set(key, pool = topPool(season, config, categories, reverseCategories))
  }
  return pool
}

/**
 * The pool a ranking's z-scores are measured against. Per game, with the
 * season's players given, that is the season's pool whatever period `players`
 * covers: a z then means the same thing for a night, a week or the season.
 * Totals depend on how many games the period holds, so they keep the period's
 * own pool. Null season pool (not loaded, or too few players) falls back to it too.
 */
export function rankingReferencePool(players: Player[], config: RankingsConfig, categories: RankingCategory[] = DEFAULT_CATEGORIES,
                                     reverseCategories: Set<RankingCategory> = EMPTY_REVERSE, seasonPlayers?: Player[] | null): Player[] {
  if (config.calcMode === 'per_game' && seasonPlayers && seasonPlayers !== players) {
    const season = seasonPool(seasonPlayers, config, categories, reverseCategories)
    if (season.length >= 2) return season
  }
  return topPool(players.filter(p => passesFilters(p, config)), config, categories, reverseCategories)
}

export function computePlayerRankings(players: Player[], config: RankingsConfig, categories: RankingCategory[] = DEFAULT_CATEGORIES,
                                      reverseCategories: Set<RankingCategory> = EMPTY_REVERSE, seasonPlayers?: Player[] | null): RankedPlayer[] {
  const { calcMode, weights } = config
  const filtered = players.filter(p => passesFilters(p, config))
  if (filtered.length === 0) return []

  const referencePool = rankingReferencePool(players, config, categories, reverseCategories, seasonPlayers)
  const total = (zScores: Record<RankingCategory, number>) =>
    categories.reduce((sum, cat) => sum + zScores[cat] * weights[cat], 0) / categories.length

  // Measured against the season's pool: every player of the period is scored
  // against it, and the best 300 are the ranking.
  if (referencePool.length > 0 && !filtered.includes(referencePool[0])) {
    const score = poolScorer(referencePool, calcMode, categories, reverseCategories)
    return filtered
      .map(p => {
        const zScores = score(p)
        return { player: p, zScores, totalZ: total(zScores) }
      })
      .sort((a, b) => b.totalZ - a.totalZ)
      .slice(0, 300)
  }

  const catZs = categoryZArrays(referencePool, categories, calcMode, reverseCategories)

  return referencePool
    .map((p, i) => {
      const zScores = Object.fromEntries(
        categories.map((cat, ci) => [cat, catZs[ci][i]])
      ) as Record<RankingCategory, number>
      return { player: p, zScores, totalZ: total(zScores) }
    })
    .sort((a, b) => b.totalZ - a.totalZ)
}

export function getRawValue(player: Player, cat: RankingCategory, displayMode: 'totals' | 'per_game'): number {
  return getCatValue(player, cat, displayMode)
}

// A pool's mean and spread per category, worked out once, as a function that
// scores any player line against them.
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

/** Per-game value ranks for everyone with GP > 0 — same baseline as Player Rankings (minGp 0). */
export function buildPerGameValueRanksByPlayerId(
  players: Player[],
  categories: RankingCategory[] = DEFAULT_CATEGORIES,
  reverseCategories: Set<RankingCategory> = EMPTY_REVERSE,
  seasonPlayers?: Player[] | null,
): Map<number, { rank: number; totalZ: number }> {
  const { available } = partitionByDataAvailability(players)
  const weights = Object.fromEntries(categories.map((c) => [c, 1])) as Record<RankingCategory, number>
  const config: RankingsConfig = { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights }
  const ranked = computePlayerRankings(available, config, categories, reverseCategories, seasonPlayers)
  const referencePool = rankingReferencePool(available, config, categories, reverseCategories, seasonPlayers)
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

// One player's place in the Player Rankings page's default view (season,
// per-game, equal weights, no filters), so a profile shows the same rank/Z
// that page shows. Computed from the players list the caller already has.
export function getPlayerRankSummary(players: Player[], playerId: number, categories: RankingCategory[] = DEFAULT_CATEGORIES,
                                     reverseCategories: Set<RankingCategory> = EMPTY_REVERSE, seasonPlayers?: Player[] | null): PlayerRankSummary | null {
  const available = partitionByDataAvailability(players).available
  const target = available.find(p => p.player_id === playerId)
  if (!target || target.stats.gp <= 0) return null

  const weights = Object.fromEntries(categories.map(c => [c, 1])) as Record<RankingCategory, number>
  const config: RankingsConfig = { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights }
  const ranked = computePlayerRankings(available, config, categories, reverseCategories, seasonPlayers)
  if (ranked.length === 0) return null

  const idx = ranked.findIndex(r => r.player.player_id === playerId)
  if (idx >= 0) {
    const positionRanks = target.positions.map(position => ({
      position,
      rank: ranked.slice(0, idx + 1).filter(r => r.player.positions.includes(position)).length,
    }))
    return { rank: idx + 1, poolSize: ranked.length, totalZ: ranked[idx].totalZ, zScores: ranked[idx].zScores, positionRanks }
  }

  const pool = rankingReferencePool(available, config, categories, reverseCategories, seasonPlayers)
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
