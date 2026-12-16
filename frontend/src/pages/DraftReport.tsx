import { useMemo, useState } from 'react'
import { usePersistedState } from '../hooks/usePersistedState'
import { useFollowMyTeamId } from '../hooks/useFollowMyTeam'
import { useGetDraftReportQuery, useGetAllPlayersQuery, useGetLeagueSummaryQuery } from '../store/api/fantasyApi'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import DraftReportView from '../components/draft/DraftReportView'
import type { DraftSortCol } from '../components/draft/DraftReportPicks'
import { getErrorMessage } from '../utils/errorMessage'
import { FF_DRAFT_STEALS_BUSTS } from '../config/featureFlags'
import { orderCategories } from '../utils/statOrder'
import { DEFAULT_CATEGORIES, effectiveRankingWeights, type RankingCategory } from '../utils/playerRankings'
import { buildDraftBoard, buildScoredPicks, buildTeamDiffRanking, isHeatReady, topBusts, topSteals, type ScoredPick } from '../utils/draftReport'

const RANKING_WEIGHT_DEFAULT = Object.fromEntries(DEFAULT_CATEGORIES.map(c => [c, 1])) as Record<RankingCategory, number>

const sortValue = (p: ScoredPick, col: DraftSortCol) =>
  col === 'pick' ? p.pick : col === 'diff' ? p.diff ?? -9999 : p.valueRank ?? 9999

export default function DraftReport() {
  // Keep the draft report in sync with the Player Rankings season pool.
  const [calcMode, setCalcMode] = usePersistedState<'totals' | 'per_game'>('playerRankings.calcMode', 'per_game')
  const [minGp] = usePersistedState('playerRankings.minGp', 0)
  const [minMin] = usePersistedState('playerRankings.minMin', 0)
  const [weights] = usePersistedState('playerRankings.weights', RANKING_WEIGHT_DEFAULT)
  const [teamDiffTopN, setTeamDiffTopN] = usePersistedState<number | null>('draftReport.teamDiffTopN', null)
  const [sort, setSort] = useState<{ col: DraftSortCol; asc: boolean }>({ col: 'pick', asc: true })
  const [teamFilter, setTeamFilter] = useState<number | null>(null)
  useFollowMyTeamId(teamFilter, setTeamFilter)

  const { data: draftReport, isLoading: draftLoading, error: draftError } = useGetDraftReportQuery()
  const { data: playersData, isLoading: poolLoading, error: poolError } = useGetAllPlayersQuery({ limit: 1200, time_period: 'season' })
  const { data: summary } = useGetLeagueSummaryQuery()

  const scoredPicks = useMemo(() => {
    if (!draftReport || !playersData) return []
    const categories = orderCategories(playersData.categories?.length ? playersData.categories : DEFAULT_CATEGORIES)
    return buildScoredPicks(draftReport.picks, playersData.players, calcMode, {
      categories,
      reverseCategories: new Set(playersData.reverse_categories ?? []),
      weights: effectiveRankingWeights(categories, weights),
      minGp,
      minMin,
    })
  }, [draftReport, playersData, calcMode, weights, minGp, minMin])
  const board = useMemo(() => buildDraftBoard(scoredPicks), [scoredPicks])
  const teamDiffs = useMemo(() => FF_DRAFT_STEALS_BUSTS ? buildTeamDiffRanking(scoredPicks, teamDiffTopN) : [], [scoredPicks, teamDiffTopN])
  const steals = useMemo(() => FF_DRAFT_STEALS_BUSTS ? topSteals(scoredPicks) : [], [scoredPicks])
  const busts = useMemo(() => FF_DRAFT_STEALS_BUSTS ? topBusts(scoredPicks) : [], [scoredPicks])
  const sortedPicks = useMemo(() => scoredPicks.filter(p => teamFilter === null || p.team_id === teamFilter).sort((a, b) => {
    const difference = sortValue(a, sort.col) - sortValue(b, sort.col)
    return sort.asc ? difference : -difference
  }), [scoredPicks, sort, teamFilter])

  if (draftLoading || poolLoading) return <LoadingSpinner />
  if (draftError || poolError) return <ErrorMessage message={getErrorMessage(draftError ?? poolError, 'Failed to load draft report.')} />

  return (
    <DraftReportView
      calcMode={calcMode}
      onCalcModeChange={setCalcMode}
      board={board}
      totalPicks={scoredPicks.length}
      showHeat={isHeatReady(summary?.season_start)}
      showInsights={FF_DRAFT_STEALS_BUSTS}
      teamDiffs={teamDiffs}
      teamDiffTopN={teamDiffTopN}
      onTeamDiffTopNChange={setTeamDiffTopN}
      steals={steals}
      busts={busts}
      picks={sortedPicks}
      sortCol={sort.col}
      sortAsc={sort.asc}
      onSort={col => setSort(current => ({ col, asc: current.col !== col || !current.asc }))}
      teamFilter={teamFilter}
      onTeamFilterChange={setTeamFilter}
    />
  )
}
