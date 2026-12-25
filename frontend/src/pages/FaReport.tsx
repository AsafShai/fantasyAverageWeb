import { useMemo, useState } from 'react'
import { usePersistedState } from '../hooks/usePersistedState'
import { useFollowedWeights } from '../hooks/useCategoryWeights'
import { useLeagueActivity } from '../hooks/useLeagueActivity'
import {
  useGetAllPlayersQuery,
  useGetDraftReportQuery,
} from '../store/api/fantasyApi'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import FaReportView, { type FaPickupFilter, type FaStatusFilter } from '../components/draft/FaReportView'
import { getErrorMessage } from '../utils/errorMessage'
import {
  buildFaReportRows,
  FA_REPORT_STATUS_ON_TEAM,
  faReportCurrentStatus,
} from '../utils/faReport'

export default function FaReport() {
  const [calcMode, setCalcMode] = usePersistedState<'totals' | 'per_game'>('faReport.calcMode', 'per_game')
  const [statusFilter, setStatusFilter] = useState<FaStatusFilter>('all')
  const [pickupFilter, setPickupFilter] = useState<FaPickupFilter>({ teamId: null, kind: 'all' })

  const { data: draftReport, isLoading: draftLoading, error: draftError } = useGetDraftReportQuery()
  const { data: playersData, isLoading: poolLoading, error: poolError } = useGetAllPlayersQuery({
    limit: 1200,
    time_period: 'season',
  })
  const { data: activity, isLoading: activityLoading } = useLeagueActivity()

  const weights = useFollowedWeights()
  const rows = useMemo(() => {
    if (!draftReport || !playersData) return []
    return buildFaReportRows(draftReport.picks, playersData.players, activity, calcMode, weights)
  }, [draftReport, playersData, activity, calcMode, weights])

  const pickupTeams = useMemo(() => {
    if (!activity) return []
    const teams = new Map(activity.teams.map(team => [team.team_id, team.name]))
    for (const move of activity.moves) {
      if ((move.kind === 'add' || move.kind === 'waiver') && !teams.has(move.team_id)) {
        teams.set(move.team_id, `Team ${move.team_id}`)
      }
    }
    return [...teams].sort((a, b) => a[1].localeCompare(b[1]))
  }, [activity])

  const { counts, filtered } = useMemo(() => {
    const counts = { all: rows.length, available: 0, rostered: 0 }
    // The row builder already orders players by ascending season rank.
    const filtered = rows.filter(row => {
      const status = faReportCurrentStatus(row) === FA_REPORT_STATUS_ON_TEAM ? 'rostered' : 'available'
      counts[status] += 1
      return (statusFilter === 'all' || statusFilter === status)
        && (pickupFilter.teamId === null || row.lastFaPickup?.team_id === pickupFilter.teamId)
        && (pickupFilter.kind === 'all' || row.lastFaPickup?.kind === pickupFilter.kind)
    })
    return { counts, filtered }
  }, [rows, statusFilter, pickupFilter])

  if (draftLoading || poolLoading) return <LoadingSpinner />
  if (draftError || poolError) {
    return <ErrorMessage message={getErrorMessage(draftError ?? poolError, 'Failed to load the undrafted report.')} />
  }

  return (
    <FaReportView
      calcMode={calcMode}
      onCalcModeChange={setCalcMode}
      statusFilter={statusFilter}
      onStatusChange={setStatusFilter}
      pickupFilter={pickupFilter}
      onPickupFilterChange={setPickupFilter}
      pickupTeams={pickupTeams}
      counts={counts}
      history={activity ? 'ready' : activityLoading ? 'loading' : 'unavailable'}
      rows={filtered}
    />
  )
}
