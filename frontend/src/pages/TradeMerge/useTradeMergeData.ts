import { useMemo } from 'react'
import { useGetAllPlayersQuery, useGetLeagueSummaryQuery, useGetRankingsQuery, useGetTeamsListQuery } from '../../store/api/fantasyApi'
import type { CustomDateRange, Player, Team, TimePeriod } from '../../types/api'
import { DEFAULT_CATEGORIES, type RankingCategory } from '../../utils/playerRankings'
import { orderCategories } from '../../utils/statOrder'
import { useTradeData } from '../../hooks/useTradeData'
import { playerKey, type ScoredPlayer } from '../../components/rosterLab/rosterMath'
import { categoryRanksByTeam, periodRankWindow } from '../Trade/utils/periodTeamRanks'
import { scoreTradePlayers } from './scoreTrade'

/**
 * Everything the merged Trade Analyzer reads: every player in the period (the
 * rosters and the free agents come from the same list), their Z the way Player
 * Rankings scores them, and each team's category ranks over the period.
 * Players with 0 GP stay on the roster and in search; they are scored after
 * the ranked pool.
 */
export function useTradeMergeData(timePeriod: TimePeriod, customRange: CustomDateRange | null, weights: Record<string, number>) {
  const customParams = timePeriod === 'custom' && customRange ? { start: customRange.start, end: customRange.end } : {}
  const { data: teams = [], isLoading: isLoadingTeams } = useGetTeamsListQuery()
  const { data, isLoading, isFetching, error } = useGetAllPlayersQuery({ page: 1, limit: 1200, time_period: timePeriod, ...customParams })
  // Rank, Z and the per-category Z of the deal's players, the same lookup the old Trade Analyzer used.
  const trade = useTradeData(null, null, 'team', timePeriod, customRange, weights)

  const { data: summary } = useGetLeagueSummaryQuery()
  const rankWindow = periodRankWindow(timePeriod, customRange, summary?.season_start, summary?.data_date)
  const needsSummary = timePeriod !== 'season' && timePeriod !== 'custom' && !summary
  const { currentData: rankings } = useGetRankingsQuery(rankWindow ?? {}, { skip: needsSummary || (timePeriod === 'custom' && !rankWindow) })
  const ranksByTeam = useMemo(() => categoryRanksByTeam(rankings), [rankings])

  const categories: RankingCategory[] = useMemo(
    () => orderCategories(data?.categories?.length ? data.categories : DEFAULT_CATEGORIES),
    [data],
  )
  const reverseCategories = useMemo(() => new Set<RankingCategory>(data?.reverse_categories ?? []), [data])
  const scored = useMemo(
    () => scoreTradePlayers(data?.players ?? [], categories, reverseCategories, weights),
    [data, categories, reverseCategories, weights],
  )
  const scoredByKey = useMemo(() => new Map(scored.map(s => [s.key, s])), [scored])
  const playersByKey = useMemo(() => new Map((data?.players ?? []).map(p => [playerKey(p), p])), [data])

  const { playerValue } = trade
  /** Total Z with the current weights; 0-GP players stay at 0. */
  const totalZ = useMemo(() => (s: ScoredPlayer) => (s.rank === 0 ? 0 : (playerValue(s.player)?.z ?? s.totalZ)), [playerValue])
  const rankOf = useMemo(() => (p: Player) => playerValue(p)?.rank ?? null, [playerValue])
  const teamName = useMemo(() => {
    const byId = new Map(teams.map((t: Team) => [t.team_id, t.team_name]))
    return (id: number) => byId.get(id) ?? 'Another team'
  }, [teams])

  return {
    ...trade,
    teams,
    isLoading: isLoading || isLoadingTeams,
    isFetching,
    error,
    categories,
    reverseCategories,
    scored,
    scoredByKey,
    playersByKey,
    ranksByTeam,
    totalZ,
    rankOf,
    teamName,
  }
}

export type TradeMergeData = ReturnType<typeof useTradeMergeData>
