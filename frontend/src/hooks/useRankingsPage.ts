import { useEffect, useState } from 'react'
import { useDateRangeFilter } from './useDateRangeFilter'
import { useUrlState, enumParam, isoDateParam, stringParam } from './useUrlState'
import { useLiveQuery } from './useLiveQuery'
import { useGetRankingsQuery, useGetLeagueSummaryQuery, useGetRankChangesQuery } from '../store/api/fantasyApi'
import { usePersistedState } from './usePersistedState'
import type { CustomDateRange, TimePeriod } from '../types/api'
import { todayIso, getDateNDaysAgo, presetRangeStart } from '../utils/dateRange'
import { useMyTeam } from '../context/MyTeamContext'
import { useMobileRedesign } from '../mobile/flag'

export const RANKINGS_URL_SCHEMA = {
  from: isoDateParam(),
  to: isoDateParam(),
  mode: enumParam(['averages', 'totals'] as const, 'averages'),
  view: enumParam(['standings', 'rankings'] as const, 'rankings'),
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
      sort: sortBy,
      order: sortOrder,
    })
  }, [setUrlState, appliedDates, mode, viewMode, sortBy, sortOrder])

  const { data, error, isLoading } = useLiveQuery(useGetRankingsQuery, appliedDates)
  // Last night's moves belong to the default (season-to-date) view only.
  const [showMoves, setShowMoves] = usePersistedState('rankings.showMoves', true)
  const [layout, setLayout] = usePersistedState<'cards' | 'table'>('rankings.layout', 'table')
  const showCards = layout === 'cards'
  const showTable = layout === 'table'
  // While tonight is live these are tonight's moves (decision 7), so they poll with it.
  const { data: rankChanges } = useLiveQuery(useGetRankChangesQuery, mode, { skip: isDateRangeActive })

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

  return {
    isMyTeam, myTeamId, mobile, sortBy, sortOrder, setSortOrder, mode, setMode, viewMode, setViewMode, today, summary,
    summaryLoading, startDate, endDate, dateError, appliedDates, isDateRangeActive, setStartDate, setEndDate,
    fillDates, applyDates, clearDates, data, error, isLoading, showMoves, setShowMoves, layout, setLayout, showCards,
    showTable, rankChanges, lastNightDate, handlePeriod, handleCustomRange, handleSort,
  }
}
