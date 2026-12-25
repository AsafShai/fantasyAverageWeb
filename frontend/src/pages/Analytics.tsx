import { orderHeatmap } from '../utils/heatmapOrder'
import { useState, type JSX } from 'react'
import { useDateRangeFilter } from '../hooks/useDateRangeFilter'
import { useIsDarkTheme } from '../hooks/useIsDarkTheme'
import { useGetHeatmapDataQuery, useGetLeagueSummaryQuery } from '../store/api/fantasyApi'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import DataDateBadge from '../components/DataDateBadge'
import LiveBadge from '../components/live/LiveBadge'
import { useLiveQuery } from '../hooks/useLiveQuery'
import { liveRangeNote, tonightGpPlus } from '../utils/liveTonight'
import LiveRangeNote from '../components/live/LiveRangeNote'
import StandingsRace from './StandingsRace'
import ShootingStatsSection from '../components/ShootingStatsSection'
import type { HeatmapData, Team } from '../types/api'
import { getHeatmapColor, getTextColor } from '../utils/colorUtils'
import { todayIso, presetRangeStart } from '../utils/dateRange'
import { MyTeamMark } from '../components/MyTeamMark'
import { myTeamRowClass } from '../myTeam/display'
import { useMyTeam } from '../context/MyTeamContext'
import { useMobileRedesign } from '../mobile/flag'
import { useUrlState, enumParam } from '../hooks/useUrlState'
import { AnalyticsMobile, type AnalyticsUrlTab } from '../mobile/pages/analytics/AnalyticsMobile'
import { TextInput, Button, Heading, Toggle, Card, Notice, Table, ariaSort, RowButton, SortButton } from '../ui'

type AnalyticsTab = 'heatmap' | 'rankingsOverTime' | 'shootingStats'

const ANALYTICS_TABS: { key: AnalyticsTab; label: string }[] = [
  { key: 'heatmap', label: 'Heatmap' },
  { key: 'rankingsOverTime', label: 'Rankings Over Time' },
  { key: 'shootingStats', label: 'Shooting Stats' },
]

// Phone layout only: the tab is in the URL (?tab=heat|race|shots) so a view has
// its own link; desktop keeps today's in-page tab state.
const URL_TABS = ['heat', 'race', 'shots'] as const
const ANALYTICS_URL_SCHEMA = { tab: enumParam<AnalyticsUrlTab>(URL_TABS, 'heat') }

const formatDate = (d: string) =>
  new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

const Analytics = () => {
  const { isMyTeam } = useMyTeam()
  const isDark = useIsDarkTheme()

  const mobile = useMobileRedesign()
  const [urlState, setUrlState] = useUrlState(ANALYTICS_URL_SCHEMA)
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('heatmap')
  const [sortBy, setSortBy] = useState<string | null>(null)
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [highlightedTeamId, setHighlightedTeamId] = useState<number | null>(null)
  const today = todayIso()
  const { data: summary } = useGetLeagueSummaryQuery()
  const { startDate, endDate, dateError, appliedDates, isDateRangeActive, setStartDate, setEndDate, fillDates, applyDates, clearDates } = useDateRangeFilter({ seasonStart: summary?.season_start, today })
  const { data: heatmapData, error, isLoading } = useLiveQuery(useGetHeatmapDataQuery, appliedDates)

  const handleTeamClick = (teamId: number) => {
    setHighlightedTeamId(prev => prev === teamId ? null : teamId)
  }

  const dirOf = (column: string) => (sortBy === column ? sortOrder : null)

  const handleSort = (column: string) => {
    if (sortBy === column) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')
    } else {
      setSortBy(column)
      setSortOrder(column === 'team' ? 'asc' : 'desc')
    }
  }

  if (isLoading) return <LoadingSpinner />
  // Same reasoning as Rankings: a bad custom range shouldn't take down the
  // whole page — only a failure on the default (no range) query is fatal.
  if (error && !isDateRangeActive) return <ErrorMessage message={getErrorMessage(error, 'Failed to load analytics data')} />
  const hasDateMismatch = heatmapData && isDateRangeActive && (
    (heatmapData.actual_start_date && heatmapData.actual_start_date !== heatmapData.date_range_start) ||
    (heatmapData.actual_end_date && heatmapData.actual_end_date !== heatmapData.date_range_end)
  )
  // A range that ends today: its live note replaces the "closest available data" one.
  const rangeNote = isDateRangeActive ? liveRangeNote(heatmapData?.live, heatmapData?.actual_start_date, heatmapData?.actual_end_date) : null
  // GP "+N": games counted tonight (only values, ranks, colours and this change on the heatmap).
  const gpTonight = new Map<number, string>()
  heatmapData?.teams.forEach((t, i) => {
    const plus = tonightGpPlus(heatmapData.live, heatmapData.gp_tonight?.[i])
    if (plus) gpTonight.set(t.team_id, plus)
  })

  if (mobile) {
    const sorted = heatmapData ? orderHeatmap(heatmapData, sortBy, sortOrder) : null
    return (
      <AnalyticsMobile
        tab={urlState.tab}
        onTab={(tab) => setUrlState({ tab })}
        dataDate={heatmapData?.data_date}
        espnUpdatedAt={summary?.espn_updated_at}
        live={heatmapData?.live}
        heatmap={sorted}
        sort={sortBy ? { key: sortBy, dir: sortOrder } : null}
        onSort={(s) => { setSortBy(s.key); setSortOrder(s.dir) }}
        highlightedTeamId={highlightedTeamId}
        onTeamTap={handleTeamClick}
        isMyTeam={isMyTeam}
        isDark={isDark}
        startDate={startDate}
        endDate={endDate}
        minDate={summary?.season_start}
        today={today}
        dateError={dateError}
        onStartDate={setStartDate}
        onEndDate={setEndDate}
        onApply={applyDates}
        onClear={clearDates}
        onQuickRange={days => fillDates(presetRangeStart(days, summary?.season_start), today)}
        appliedRangeLabel={isDateRangeActive ? `${formatDate(appliedDates.startDate!)} - ${formatDate(appliedDates.endDate!)}` : ''}
        mismatchNote={rangeNote ?? (hasDateMismatch
          ? `Note: closest available data used - showing ${formatDate(heatmapData!.actual_start_date!)} - ${formatDate(heatmapData!.actual_end_date!)}`
          : undefined)}
        gpTonight={gpTonight}
        rangeError={error && isDateRangeActive ? getErrorMessage(error, 'Could not load analytics data for this date range.') : undefined}
        race={<StandingsRace />}
        shots={<ShootingStatsSection />}
      />
    )
  }

  const renderHeatmapTable = (data: HeatmapData | undefined, title: string, description: string): JSX.Element | null => {
    if (!data) return null

    const sortedData = data ? orderHeatmap(data, sortBy, sortOrder) : null
    if (!sortedData) return null

    const titleWithRange = isDateRangeActive
      ? <>{title}<span className="ml-2 text-lg font-normal text-muted">– {formatDate(appliedDates.startDate!)} - {formatDate(appliedDates.endDate!)}</span></>
      : title

    return (
      <div className="mb-6">
        <Heading className="font-semibold mb-2">{titleWithRange}</Heading>

        <div className="mb-2 flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="heatmap-from" className="text-xs text-ink-4 font-medium">From</label>
            <TextInput
              id="heatmap-from"
              aria-invalid={dateError ? true : undefined}
              aria-describedby={dateError ? 'heatmap-date-error' : undefined}
              type="date"
              value={startDate}
              min={summary?.season_start ?? undefined}
              max={endDate || today}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-3"
            />
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <label htmlFor="heatmap-to" className="text-xs text-ink-4 font-medium">To</label>
              <button
                type="button"
                onClick={() => setEndDate(today)}
                className="text-xs text-focus hover:text-accent-hover underline"
              >
                Today
              </button>
            </div>
            <TextInput
              id="heatmap-to"
              aria-invalid={dateError ? true : undefined}
              aria-describedby={dateError ? 'heatmap-date-error' : undefined}
              type="date"
              value={endDate}
              min={startDate || (summary?.season_start ?? undefined)}
              max={today}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-3"
            />
          </div>
          <Button
            variant="primary"
            onClick={applyDates}
            disabled={!startDate || !endDate || !!dateError}
            className="px-4 font-semibold"
          >
            Apply
          </Button>
          {(startDate || endDate) && (
            <Button onClick={clearDates} className="text-ink-4 hover:text-ink hover:border-muted">
              Clear
            </Button>
          )}
        </div>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {[1, 7, 15, 30].map(days => (
            <Button variant="ghost" size="bare"
              key={days}
              onClick={() => fillDates(presetRangeStart(days, summary?.season_start), today)}
              className="rounded bg-track-2 px-2 py-0.5 text-xs text-ink-3 hover:bg-track-3"
            >
              Last {days}d
            </Button>
          ))}
        </div>

        {dateError && (
          <p id="heatmap-date-error" role="alert" className="mb-3 text-sm text-danger">{dateError}</p>
        )}

        {rangeNote && <LiveRangeNote live={heatmapData?.live} text={rangeNote} className="mb-3 px-4 py-2 border rounded-md" />}
        {!rangeNote && hasDateMismatch && (
          <Notice className="mb-3">
            Note: closest available data used - showing {formatDate(heatmapData!.actual_start_date!)} - {formatDate(heatmapData!.actual_end_date!)}
          </Notice>
        )}

        {error && isDateRangeActive && (
          <div role="alert" className="mb-3 px-4 py-2 bg-tint-red border border-line-red rounded-md text-sm text-danger-strong">
            {getErrorMessage(error, 'Could not load analytics data for this date range.')}
          </div>
        )}

        <p className="text-ink-4 mb-4">{description}</p>

        <Table aria-label={title} size="own" head="own" boxClassName="overflow-auto max-h-[70vh]">
          <thead className="sticky top-0 z-20 bg-surface">
            <tr>
              <th
                scope="col"
                aria-sort={ariaSort(dirOf('team'))}
                className="px-4 py-2 text-left cursor-pointer hover:bg-sunken-2 transition-colors duration-150"
                onClick={() => handleSort('team')}
              >
                <SortButton dir={dirOf('team')} className="flex items-center">
                  Team
                  {sortBy === 'team' && (
                    <span aria-hidden="true" className="ml-1">
                      {sortOrder === 'asc' ? '↑' : '↓'}
                    </span>
                  )}
                </SortButton>
              </th>
              {sortedData.categories.map((category: string) => (
                <th
                  scope="col"
                  key={category}
                  aria-sort={ariaSort(dirOf(category))}
                  className="px-2 py-2 text-center text-xs cursor-pointer hover:bg-sunken-2 transition-colors duration-150 border-l border-line"
                  onClick={() => handleSort(category)}
                >
                  <SortButton dir={dirOf(category)} className="flex w-full items-center justify-center">
                    {category}
                    {sortBy === category && (
                      <span aria-hidden="true" className="ml-1">
                        {sortOrder === 'asc' ? '↑' : '↓'}
                      </span>
                    )}
                  </SortButton>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedData.teams.map((team: Team, teamIndex: number) => {
              const isHighlighted = highlightedTeamId === team.team_id
              return (
                <tr
                  key={team.team_id}
                  className={`transition-all duration-150 ${
                    isHighlighted ? 'border-[3px] border-black dark:border-white' : ''
                  }`}
                >
                  <th scope="row"
                    className={`ui-row-name px-4 py-2 cursor-pointer transition-colors duration-150 ${
                      isHighlighted ? 'font-bold' : 'font-medium hover:bg-sunken-2'
                    } ${myTeamRowClass(isMyTeam(team.team_id))}`}
                    onClick={() => handleTeamClick(team.team_id)}
                  >
                    <RowButton aria-pressed={isHighlighted} onClick={() => handleTeamClick(team.team_id)}>{team.team_name}</RowButton>
                    <MyTeamMark teamId={team.team_id} />
                  </th>
                  {sortedData.normalized_data[teamIndex]?.map((value: number, catIndex: number) => {
                    const cellValue: number | undefined = sortedData.data[teamIndex]?.[catIndex]
                    const rank: number | undefined = sortedData.ranks_data[teamIndex]?.[catIndex]
                    const category = sortedData.categories[catIndex]
                    const isPercentage = category === 'FG%' || category === 'FT%'
                    const displayValue = category === 'GP'
                      ? Math.round(cellValue ?? 0)
                      : isPercentage
                      ? ((cellValue ?? 0) * 100).toFixed(4) + '%'
                      : (cellValue?.toFixed(4) ?? '0.0000')
                    return (
                      <td
                        key={catIndex}
                        className={`px-2 py-2 text-center text-xs relative ${
                          category === 'GP' ? 'border-l-4 border-ink-3 dark:border-line-strong' : 'border-l border-line-strong'
                        }`}
                        style={{
                          backgroundColor: getHeatmapColor(value, isDark),
                          color: getTextColor(value, isDark)
                        }}
                      >
                        <span>{displayValue}</span>
                        {category === 'GP' && gpTonight.has(team.team_id) && (
                          <span className="ml-1 text-3xs font-semibold opacity-80">{gpTonight.get(team.team_id)}</span>
                        )}
                        {rank !== undefined && rank > 0 && (
                          <span className="absolute bottom-0.5 right-0.5 text-2xs opacity-85 font-semibold">
                            ({rank})
                          </span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </Table>
      </div>
    )
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8">
      <div className="sticky top-14 z-10 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 bg-sunken pt-4 pb-3 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <Heading as="h1" size="page">League Analytics</Heading>
          {heatmapData?.data_date
            ? <DataDateBadge dataDate={heatmapData.data_date} />
            : <LiveBadge liveDetail="finished" live={heatmapData?.live} espnUpdatedAt={summary?.espn_updated_at} />}
        </div>
        {/* mobile: the three tabs split the width (a long label wraps) instead of
            scrolling the last one off screen */}
        <div className="grid grid-cols-3 gap-2 sm:flex">
          {ANALYTICS_TABS.map(tab => (
            <Toggle
              on={activeTab === tab.key}
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-2 py-2 sm:px-4 rounded-md text-sm font-semibold leading-tight sm:whitespace-nowrap ${activeTab === tab.key ? '' : 'bg-track'}`}
            >
              {tab.label}
            </Toggle>
          ))}
        </div>
      </div>

      {activeTab === 'heatmap' && (
        <Card look="soft" className="p-6">
          {renderHeatmapTable(
            heatmapData,
            "Performance Heatmap",
            "Visual representation of team performance across different categories. Red indicates below-average performance, white indicates league-average performance, and green indicates above-average performance. Click column headers to sort by team name or category values."
          )}
        </Card>
      )}

      {activeTab === 'rankingsOverTime' && (
        <Card look="soft" className="p-6">
          <StandingsRace />
        </Card>
      )}

      {activeTab === 'shootingStats' && <ShootingStatsSection />}
    </div>
  )
}

export default Analytics
