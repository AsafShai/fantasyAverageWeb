import { useEffect, useState } from 'react'
import { useDateRangeFilter } from './useDateRangeFilter'
import { useUrlState, boolParam, enumParam, isoDateParam, stringParam } from './useUrlState'
import { useLiveQuery } from './useLiveQuery'
import { useGetRankingsQuery, useGetLeagueSummaryQuery, useGetRankChangesQuery } from '../store/api/fantasyApi'
import { usePersistedState } from './usePersistedState'
import type { CustomDateRange, TimePeriod } from '../types/api'
import { liveMoment } from '../utils/live'
import { todayIso, getDateNDaysAgo, presetRangeStart } from '../utils/dateRange'
import { useMyTeam } from '../context/MyTeamContext'
import { useMobileRedesign } from '../mobile/flag'

export const RANKINGS_URL_SCHEMA = {
  from: isoDateParam(),
  to: isoDateParam(),
  mode: enumParam(['averages', 'totals'] as const, 'averages'),
  view: enumParam(['standings', 'rankings'] as const, 'rankings'),
  heat: boolParam(false),
  sort: stringParam('total_points'),
  order: enumParam(['asc', 'desc'] as const, 'desc'),
}

export const PERIOD_DAYS: Partial<Record<TimePeriod, number>> = { last_7: 7, last_15: 15, last_30: 30 }

/** State, address and data of the Standings and Rankings page. */
export function useRankingsPage() {
  const { isMyTeam, myTeamId } = useMyTeam()
  const mobile = useMobileRedesign()
  const [urlState, setUrlState] = useUrlState(RANKINGS_URL_SCHEMA)
  const hasUrlRange = urlState.from !== '' && urlState.to !== '' && urlState.from <= urlState.to
  const [sortBy, setSortBy] = useState<string>(urlState.sort)
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(urlState.order)
  const [mode, setMode] = useState<'averages' | 'totals'>(urlState.mode)
  const [viewMode, setViewMode] = useState<'standings' | 'rankings'>(urlState.view)
  // Remembered, and only for Standings: in Rankings a cell is already the place. A link with heat=1 turns it on.
  const [heatmap, setHeatmap] = usePersistedState('rankings.heatmap', false, urlState.heat || undefined)
  const heatOn = viewMode === 'standings' && heatmap
  const [spotlightId, setSpotlightId] = useState<number | null>(null)
  const today = todayIso()
  const { data: summary, isLoading: summaryLoading } = useGetLeagueSummaryQuery()
  const { startDate, endDate, dateError, appliedDates, isDateRangeActive, setStartDate, setEndDate, fillDates, applyDates, clearDates, applyRange } = useDateRangeFilter({ seasonStart: summary?.season_start, today,
    initial: hasUrlRange ? { startDate: urlState.from, endDate: urlState.to } : undefined })

  useEffect(() => {
    setUrlState({
      from: appliedDates.startDate ?? '',
      to: appliedDates.endDate ?? '',
      mode,
      view: viewMode,
      heat: heatOn,
      sort: sortBy,
      order: sortOrder,
    })
  }, [setUrlState, appliedDates, mode, viewMode, heatOn, sortBy, sortOrder])

  const { data, error, isLoading } = useLiveQuery(useGetRankingsQuery, appliedDates)
  // Last night's moves belong to the default (season-to-date) view only.
  const [showMoves, setShowMoves] = usePersistedState('rankings.showMoves', true)
  const [layout, setLayout] = usePersistedState<'cards' | 'table'>('rankings.layout', 'table')
  const showCards = layout === 'cards'
  const showTable = layout === 'table'
  // While tonight is live these are tonight's moves (decision 7), so they poll with it.
  // The heatmap also needs them for a range that reaches tonight: the games in its GP column.
  const rangeHasTonight = heatOn && isDateRangeActive && liveMoment(data?.live) !== null
  const { data: rankChanges } = useLiveQuery(useGetRankChangesQuery, mode, { skip: isDateRangeActive && !rangeHasTonight })

  const lastNightDate = summary?.data_date || getDateNDaysAgo(1)

  const handlePeriod = (period: TimePeriod) => {
    if (period === 'season') {
      clearDates()
      return
    }
    if (period === 'last_night') {
      applyRange(lastNightDate, lastNightDate, true)
      return
    }
    const days = PERIOD_DAYS[period]
    if (!days) return
    applyRange(presetRangeStart(days, summary?.season_start), today)
  }

  const handleCustomRange = (range: CustomDateRange | null) => {
    if (!range) {
      clearDates()
      return
    }
    applyRange(range.start, range.end)
  }

  const handleSort = (column: string) => {
    if (sortBy === column) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')
    } else {
      setSortBy(column)
      setSortOrder('desc')
    }
  }

  const toggleSpotlight = (teamId: number) => setSpotlightId(id => (id === teamId ? null : teamId))

  return {
    heatmap, setHeatmap, heatOn, spotlightId: heatOn ? spotlightId : null, toggleSpotlight, rangeHasTonight,
    isMyTeam, myTeamId, mobile, sortBy, sortOrder, setSortOrder, mode, setMode, viewMode, setViewMode, today, summary,
    summaryLoading, startDate, endDate, dateError, appliedDates, isDateRangeActive, setStartDate, setEndDate,
    fillDates, applyDates, clearDates, data, error, isLoading, showMoves, setShowMoves, layout, setLayout, showCards,
    showTable, rankChanges, lastNightDate, handlePeriod, handleCustomRange, handleSort,
  }
}
