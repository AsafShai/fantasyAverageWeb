import type { Player } from '../../types/api'
import {
  categoryZAgainstPool,
  computePlayerRankings,
  scoreAgainstPool,
  DEFAULT_CATEGORIES,
  type RankingCategory,
} from '../../utils/playerRankings'
import { playerKey, type ScoredPlayer } from '../../components/rosterLab/rosterMath'

/** True when the player has games in the selected period. */
export const playedInPeriod = (player: Player) => player.has_data !== false && player.stats.gp > 0

const zeroZ = (categories: RankingCategory[]) =>
  Object.fromEntries(categories.map(c => [c, 0])) as Record<RankingCategory, number>

/**
 * Score every player the Trade Analyzer needs: ranked Z for anyone with a game,
 * plus rostered players and free agents with 0 GP so they stay visible, pickable
 * and droppable. Idle players sit after the ranked pool with Z 0.
 */
export function scoreTradePlayers(
  players: Player[],
  categories: RankingCategory[] = DEFAULT_CATEGORIES,
  reverseCategories: Set<RankingCategory> = new Set(),
  weights: Record<string, number> = Object.fromEntries(categories.map(c => [c, 1])),
): ScoredPlayer[] {
  const pool = players.filter(playedInPeriod)
  const ranked = computePlayerRankings(
    pool, { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights }, categories, reverseCategories,
  )
  const referencePool = ranked.map(r => r.player)
  const inPool = new Set(referencePool.map(playerKey))
  const rest = pool.filter(p => !inPool.has(playerKey(p))).map(player => {
    const zScores = categoryZAgainstPool(player, referencePool, 'per_game', categories, reverseCategories)
    const totalZ = scoreAgainstPool(player, referencePool, 'per_game', weights, categories, reverseCategories)
    return { player, zScores, totalZ }
  })
  const scored = [...ranked.map(r => ({ player: r.player, zScores: r.zScores, totalZ: r.totalZ })), ...rest]
    .sort((a, b) => b.totalZ - a.totalZ)
    .map((r, i) => ({ key: playerKey(r.player), player: r.player, rank: i + 1, totalZ: r.totalZ, zScores: r.zScores }))
  const seen = new Set(scored.map(s => s.key))
  const idle = players
    .filter(p => !seen.has(playerKey(p)))
    .map(player => ({
      key: playerKey(player),
      player,
      rank: 0,
      totalZ: 0,
      zScores: zeroZ(categories),
    }))
  return [...scored, ...idle]
}
