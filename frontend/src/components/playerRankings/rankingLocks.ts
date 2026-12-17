import type { Player, PlayerStats } from '../../types/api'
import { categoryZAgainstPool, type RankedPlayer, type RankingsConfig } from '../../utils/playerRankings'
import { playerRankKey, type RankedRow } from './rankingsTableShared'

export type LockedPlayer = Pick<Player, 'player_id' | 'player_name'>

export function sameLockedPlayer(a: LockedPlayer, b: LockedPlayer) {
  return a.player_id != null && b.player_id != null
    ? a.player_id === b.player_id
    : a.player_name === b.player_name
}

const EMPTY_STATS: PlayerStats = {
  pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, ftm: 0, fta: 0,
  fg_percentage: 0, ft_percentage: 0, three_pm: 0, minutes: 0, gp: 0,
}

/** Match and limit normal results first. Locks never change those rows or the scoring pool. */
export function rankingRows({
  players, ranked, baseline, locks, includeOutsideFilters, matches, limit, config, categories, reverseCategories,
}: {
  players: Player[]
  ranked: RankedPlayer[]
  baseline: Map<string, { rank: number; totalZ: number }> | null
  locks: LockedPlayer[]
  includeOutsideFilters: boolean
  matches: (player: Player) => boolean
  limit: number | null
  config: Pick<RankingsConfig, 'calcMode' | 'weights'>
  categories: string[]
  reverseCategories: Set<string>
}) {
  const rankedRows = ranked.map((entry, idx): RankedRow => {
    const rank = idx + 1
    const base = baseline?.get(playerRankKey(entry.player))
    return {
      ranked: entry, rank,
      gain: base == null ? null : base.rank - rank,
      gainZ: base == null ? null : entry.totalZ - base.totalZ,
    }
  })
  const matchesBeforeLimit = rankedRows.filter(row => matches(row.ranked.player))
  const visible = limit == null ? matchesBeforeLimit : matchesBeforeLimit.slice(0, limit)
  if (locks.length === 0) return { rows: visible, matchCount: visible.length, extraCount: 0 }

  const pool = ranked.map(row => row.player)
  const currentByKey = new Map(players.map(player => [playerRankKey(player), player]))
  const rankedByKey = new Map(rankedRows.map(row => [playerRankKey(row.ranked.player), row]))
  const visibleKeys = new Set(visible.map(row => playerRankKey(row.ranked.player)))
  const retained = new Map<string, RankedRow>()
  for (const lock of locks) {
    const current = currentByKey.get(playerRankKey(lock)) ?? players.find(player => sameLockedPlayer(player, lock))
    const player: Player = current ?? { ...lock, stats: EMPTY_STATS, team_id: 0, status: 'FREEAGENT', positions: [], pro_team: '' }
    const key = playerRankKey(player)
    if (retained.has(key) || (!includeOutsideFilters && !visibleKeys.has(key))) continue
    const row = rankedByKey.get(key)
    if (row) {
      retained.set(key, { ...row, locked: true })
      continue
    }

    // No invented rank or Z for an absent line. Otherwise score it against the real pool.
    const noStats = !current || current.has_data === false
    const unscored = noStats || pool.length === 0 || categories.length === 0
    const zScores = unscored ? {} : categoryZAgainstPool(player, pool, config.calcMode, categories, reverseCategories)
    const totalZ = unscored ? 0 : categories.reduce((sum, cat) => sum + zScores[cat] * config.weights[cat], 0) / categories.length
    retained.set(key, { ranked: { player, totalZ, zScores }, rank: null, locked: true, noStats, unscored })
  }

  const extra = [...retained.entries()].filter(([key]) => !visibleKeys.has(key)).map(([, row]) => row)
  return {
    rows: [...visible.map(row => retained.get(playerRankKey(row.ranked.player)) ?? row), ...extra],
    matchCount: visible.length,
    extraCount: extra.length,
  }
}
