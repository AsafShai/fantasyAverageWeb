import { useMemo } from 'react'
import type { ZScoreSource } from '../components/boxScores/ZScoreBreakdown'
import { useGetAllPlayersQuery, useGetNbaPlayerGamesQuery } from '../store/api/fantasyApi'
import { useFollowedWeights } from './useCategoryWeights'
import { averageZ, zByGame } from '../utils/playerGameLog'
import { seasonReferencePool } from '../utils/playerRankings'

/** This season's games of a player, each with its z-score. Behind the game log on desktop and phone. */
export function usePlayerGameLog(playerId: string, playerName?: string) {
  const { data, error, isLoading } = useGetNbaPlayerGamesQuery(playerId, { skip: !playerId })
  const shown = useMemo(
    () => (data?.games ?? []).filter((game) => game.season === data?.current_season),
    [data],
  )
  // Every game's Z is measured against the season's pool, like the box score.
  const { data: season } = useGetAllPlayersQuery({ page: 1, limit: 1200 })
  const weights = useFollowedWeights()
  const zs = useMemo(() => zByGame(data, season?.players, weights), [data, season, weights])
  const zSource = useMemo<ZScoreSource | undefined>(() => {
    const categories = data?.categories
    const players = season?.players
    if (!categories?.length || !players?.length) return undefined
    const reverseCategories = data?.reverse_categories ?? []
    const pool = seasonReferencePool(players, categories, new Set(reverseCategories))
    if (pool.length === 0) return undefined
    return { pool, categories, reverseCategories, weights }
  }, [data, season, weights])
  const name = playerName
    ?? season?.players?.find((player) => String(player.player_id) === playerId)?.player_name
    ?? 'Player'
  return { data, error, isLoading, shown, zs, zSource, name, avgZ: averageZ(shown, zs) }
}
