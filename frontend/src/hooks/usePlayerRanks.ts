import { useMemo } from 'react'
import { useGetAllPlayersQuery } from '../store/api/fantasyApi'
import type { Player, TimePeriod } from '../types/api'
import { buildPerGameValueRanksByPlayerId, DEFAULT_CATEGORIES, type RankingCategory } from '../utils/playerRankings'

const NO_PLAYERS: Player[] = []

/** Every player over a period, and his per-game rank in it (the Player Rankings
 *  default: league categories, equal weights, no minimum games). */
export function usePlayerRanks(period: TimePeriod = 'season') {
  const { data, isError } = useGetAllPlayersQuery({ page: 1, limit: 1200, time_period: period })
  const ranks = useMemo(() => {
    if (!data) return new Map<number, { rank: number; totalZ: number }>()
    const categories = (data.categories?.length ? data.categories : DEFAULT_CATEGORIES) as RankingCategory[]
    return buildPerGameValueRanksByPlayerId(data.players, categories, new Set((data.reverse_categories ?? []) as RankingCategory[]))
  }, [data])
  return { players: data?.players ?? NO_PLAYERS, ranks, isReady: !!data, isError }
}
