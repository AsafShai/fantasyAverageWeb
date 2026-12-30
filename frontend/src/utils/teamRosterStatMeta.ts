import type { CategoryWeights } from './categoryWeights'
import type { CSSProperties } from 'react'
import type { Player } from '../types/api'
import { getTextColor, zScoreHeatColor } from './colorUtils'
import {
  categoryZAgainstPool,
  computePlayerRankings,
  effectiveRankingWeights,
  explainScoreAgainstPool,
  partitionByDataAvailability,
  scoreAgainstPool,
  type RankingCategory,
  type ScoreExplanation,
} from './playerRankings'

export type RosterStatColumnKey =
  | 'minutes'
  | 'fg_percentage'
  | 'ft_percentage'
  | 'fgm'
  | 'fga'
  | 'ftm'
  | 'fta'
  | 'three_pm'
  | 'reb'
  | 'ast'
  | 'stl'
  | 'blk'
  | 'pts'
  | 'gp'
  | 'usg_pct'

/** Stat columns that stay plain text when heatmap mode is on. */
export const ROSTER_HEATMAP_EXCLUDED: ReadonlySet<RosterStatColumnKey> = new Set([
  'minutes',
  'gp',
  'usg_pct',
  'fgm',
  'fga',
  'ftm',
  'fta',
])

export function rosterStatHeatEligible(statKey: RosterStatColumnKey): boolean {
  return !ROSTER_HEATMAP_EXCLUDED.has(statKey)
}

export interface TeamRosterStatMeta {
  rankByPlayerId: Map<number, number | null>
  zByPlayerId: Map<number, Partial<Record<RosterStatColumnKey, number>>>
  /** The player's Z over all categories, the number his rank comes from. */
  totalZ: (playerId: number) => number | null
  /** The categories behind that Z, each before its weight. */
  explain: (playerId: number) => ScoreExplanation | null
}

export function playerUsgPct(player: Player): number | null {
  const raw = player.stats.usg_pct ?? player.stats.stats?.['USG%']
  if (raw == null || !Number.isFinite(raw)) return null
  return raw
}

function poolValue(player: Player, key: RosterStatColumnKey, calcMode: 'totals' | 'per_game'): number | null {
  const gp = Math.max(player.stats.gp, 1)
  if (key === 'usg_pct') return playerUsgPct(player)
  if (key === 'gp') return player.stats.gp
  if (key === 'minutes') {
    return calcMode === 'per_game' ? player.stats.minutes / gp : player.stats.minutes
  }
  if (key === 'fg_percentage') return player.stats.fg_percentage
  if (key === 'ft_percentage') return player.stats.ft_percentage
  const counting = player.stats[key as keyof typeof player.stats]
  if (typeof counting !== 'number') return null
  return calcMode === 'per_game' ? counting / gp : counting
}

function meanStdev(values: number[]): { mean: number; stdev: number } {
  if (values.length === 0) return { mean: 0, stdev: 0 }
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length
  return { mean, stdev: Math.sqrt(variance) }
}

function zFromPool(values: number[], value: number): number {
  const { mean, stdev } = meanStdev(values)
  if (stdev === 0) return 0
  return (value - mean) / stdev
}

const CATEGORY_BY_STAT: Partial<Record<RosterStatColumnKey, RankingCategory>> = {
  fg_percentage: 'FG%',
  ft_percentage: 'FT%',
  three_pm: '3PM',
  reb: 'REB',
  ast: 'AST',
  stl: 'STL',
  blk: 'BLK',
  pts: 'PTS',
}

/** A category without a weight counts as it is. */
const EVEN_WEIGHTS = {}

const SIMPLE_Z_STATS: RosterStatColumnKey[] = ['minutes', 'gp', 'usg_pct']

/**
 * League-wide rank (#) and per-column z-scores for the roster stats table. The
 * rank follows the site's category `weights`; a column's z is that stat alone.
 */
export function buildTeamRosterStatMeta(
  allPlayers: Player[],
  categories: RankingCategory[],
  reverseCategories: Set<RankingCategory>,
  calcMode: 'totals' | 'per_game',
  savedWeights: CategoryWeights = {},
): TeamRosterStatMeta {
  const rankByPlayerId = new Map<number, number | null>()
  const zByPlayerId = new Map<number, Partial<Record<RosterStatColumnKey, number>>>()

  const { available } = partitionByDataAvailability(allPlayers)
  const weights = effectiveRankingWeights(categories, savedWeights)
  const ranked = computePlayerRankings(
    available,
    { calcMode, minGp: 0, minMin: 0, position: null, weights },
    categories,
    reverseCategories,
  )
  const referencePool = ranked.map(r => r.player).filter(p => p.stats.gp > 0)
  const rankIndex = new Map<number, number>()
  ranked.forEach((row, i) => {
    const id = row.player.player_id
    if (id != null && row.player.stats.gp > 0) rankIndex.set(id, i + 1)
  })

  const played = new Map(available.flatMap(p => (p.player_id != null && p.stats.gp > 0 ? [[p.player_id, p] as const] : [])))
  const scored = <T>(playerId: number, score: (player: Player) => T): T | null => {
    const player = played.get(playerId)
    return player && referencePool.length > 0 ? score(player) : null
  }

  const categoryScorer = referencePool.length > 0
    ? (player: Player) => categoryZAgainstPool(player, referencePool, calcMode, categories, reverseCategories)
    : null

  const simplePools = Object.fromEntries(
    SIMPLE_Z_STATS.map(key => [
      key,
      referencePool
        .map(p => poolValue(p, key, calcMode))
        .filter((v): v is number => v != null && Number.isFinite(v)),
    ]),
  ) as Record<RosterStatColumnKey, number[]>

  for (const player of available) {
    const id = player.player_id
    if (id == null) continue
    rankByPlayerId.set(id, player.stats.gp > 0 ? rankIndex.get(id) ?? null : null)

    if (player.stats.gp <= 0) {
      zByPlayerId.set(id, {})
      continue
    }

    const zScores: Partial<Record<RosterStatColumnKey, number>> = {}
    if (categoryScorer) {
      const catZ = categoryScorer(player)
      for (const [statKey, cat] of Object.entries(CATEGORY_BY_STAT) as [RosterStatColumnKey, RankingCategory][]) {
        if (catZ[cat] != null) zScores[statKey] = catZ[cat]
      }
    }
    for (const key of SIMPLE_Z_STATS) {
      const value = poolValue(player, key, calcMode)
      const pool = simplePools[key]
      if (value != null && pool.length > 0) zScores[key] = zFromPool(pool, value)
    }
    zByPlayerId.set(id, zScores)
  }

  return {
    rankByPlayerId,
    zByPlayerId,
    totalZ: id => scored(id, player => scoreAgainstPool(player, referencePool, calcMode, weights, categories, reverseCategories)),
    explain: id => scored(id, player =>
      explainScoreAgainstPool(player, referencePool, calcMode, EVEN_WEIGHTS, categories, reverseCategories)),
  }
}

export function rosterStatHeatStyle(
  z: number | null | undefined,
  isDark = false,
  cap = 2.5,
): CSSProperties | undefined {
  if (z == null || !Number.isFinite(z)) return undefined
  const clamped = Math.max(-cap, Math.min(cap, z))
  const normalized = (clamped + cap) / (2 * cap)
  return {
    backgroundColor: zScoreHeatColor(z, cap, isDark),
    color: getTextColor(normalized, isDark),
  }
}