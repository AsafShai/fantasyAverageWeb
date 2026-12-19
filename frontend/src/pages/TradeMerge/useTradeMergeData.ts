import { useMemo } from 'react'
import { useGetAllPlayersQuery, useGetLeagueSummaryQuery, useGetRankingsQuery, useGetTeamsListQuery } from '../../store/api/fantasyApi'
import type { CustomDateRange, Player, Team, TimePeriod } from '../../types/api'
import { DEFAULT_CATEGORIES, type RankingCategory } from '../../utils/playerRankings'
import { orderCategories } from '../../utils/statOrder'
import { useTradeData } from '../../hooks/useTradeData'
import { playerKey, scorePlayers, type ScoredPlayer } from '../../components/rosterLab/rosterMath'
import { categoryRanksByTeam, periodRankWindow } from '../Trade/utils/periodTeamRanks'
import { playedInPeriod } from './analysis'

/**
 * Everything the merged Trade Analyzer reads: every player in the period (the
 * rosters and the free agents come from the same list), their Z the way Player
 * Rankings scores them, and each team's category ranks over the period.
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
  const scored = useMemo(() => {
    const players = data?.players ?? []
    const ranked = scorePlayers(players, categories, reverseCategories)
    // Rostered players with no game in the period (injured, resting) are not scored, but they
    // are still on the roster: keep them so they can be traded and the roster size stays true.
    // They carry Z 0 and count toward no average (see playedInPeriod).
    const seen = new Set(ranked.map(s => s.key))
    const zeroZ = Object.fromEntries(categories.map(c => [c, 0])) as Record<RankingCategory, number>
    const idle: ScoredPlayer[] = players
      .filter(p => p.status === 'ONTEAM' && !seen.has(playerKey(p)))
      .map((player, i) => ({ key: playerKey(player), player, rank: ranked.length + i + 1, totalZ: 0, zScores: { ...zeroZ } }))
    return [...ranked, ...idle]
  }, [data, categories, reverseCategories])
  const scoredByKey = useMemo(() => new Map(scored.map(s => [s.key, s])), [scored])
  const playersByKey = useMemo(() => new Map((data?.players ?? []).map(p => [playerKey(p), p])), [data])

  const { playerValue } = trade
  /** Total Z with the current weights; equal weights when the player is not ranked; 0 with no game in the period. */
  const totalZ = useMemo(() => (s: ScoredPlayer) => (playedInPeriod(s) ? playerValue(s.player)?.z ?? s.totalZ : 0), [playerValue])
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
