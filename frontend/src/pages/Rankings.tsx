import { useEffect, useState } from 'react'
import { useDateRangeFilter } from '../hooks/useDateRangeFilter'
import { useUrlState, enumParam, isoDateParam, stringParam } from '../hooks/useUrlState'
import { useLiveQuery } from '../hooks/useLiveQuery'
import { averagesNote } from '../utils/live'
import { liveRangeNote, moversLegend, standingsMoversLegend } from '../utils/liveTonight'
import LiveRangeNote from '../components/live/LiveRangeNote'
import { useGetRankingsQuery, useGetLeagueSummaryQuery, useGetRankChangesQuery } from '../store/api/fantasyApi'
import { usePersistedState } from '../hooks/usePersistedState'
import { Link } from 'react-router'
import { RankingsSkeleton } from '../components/PageSkeleton'
import { PhoneRankingsSkeleton } from '../mobile/PhoneSkeletons'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import DataDateBadge from '../components/DataDateBadge'
import LiveBadge from '../components/live/LiveBadge'
import type { CustomDateRange, RankingStats, TeamRankChange, TimePeriod } from '../types/api'
import { todayIso, getDateNDaysAgo, presetRangeStart } from '../utils/dateRange'
import TimePeriodSelector from '../components/TimePeriodSelector'
import '../mobile/pages/playerRankings/playerRankings.css'
import { MyTeamMark } from '../components/MyTeamMark'
import { useMyTeam } from '../context/MyTeamContext'
import { TEAM_NAME_BOX_CLASS, TEAM_NAME_CELL_CLASS, wrapFriendlyName } from '../utils/wrapName'
import { ShareCardButton } from '../components/share/ShareCardButton'
import { RankingsShareCard } from '../components/share/RankingsShareCard'
import { formatAsOf } from '../components/share/shareCardFormat'
import { orderCategories } from '../utils/statOrder'
import { useMobileRedesign } from '../mobile/flag'
import { RankingsMobile } from '../mobile/pages/rankings/RankingsMobile'
import { Card, Heading, Select, Button, Table, ARROWS, SortHeader } from '../ui'
import { COUNTER, ON_BAR } from './rankings.tones'

const formatDate = (d: string) =>
  new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

const PERCENTAGE_CATEGORIES = new Set(['FG%', 'FT%'])

// Matches the heatmap's category-cell formatting (Analytics.tsx) so the same
// stat reads identically in both places: 4 decimal places, percentages scaled to 0-100.
const formatAverageValue = (categoryKey: string, val: number) =>
  PERCENTAGE_CATEGORIES.has(categoryKey) ? (val * 100).toFixed(4) + '%' : val.toFixed(4)

const formatDelta = (n: number) => (n % 1 === 0 ? Math.abs(n).toString() : Math.abs(n).toFixed(1))

// Hangs off the right edge of its value, so values keep a straight column.
const DELTA_CLASS = 'absolute left-full top-1/2 -translate-y-1/2 ml-1 text-3xs leading-none'

/** ▲/▼ change since the previous night, small beside a number; `showSame`
 * prints a dash for no change (rank and total), otherwise nothing is shown. */
const Delta = ({ value, showSame = false }: { value: number | null | undefined; showSame?: boolean }) => {
  if (value == null) return null
  if (value > 0) return <span className={`${DELTA_CLASS} font-bold text-good`}>▲{formatDelta(value)}</span>
  if (value < 0) return <span className={`${DELTA_CLASS} font-bold text-danger`}>▼{formatDelta(value)}</span>
  return showSame ? <span className={`${DELTA_CLASS} text-faint`}>–</span> : null
}

/** Raw stat added (Totals standings), grey like GP's "+n" so it never reads as a ▲/▼ move. Zero shows nothing. */
const formatStatAdded = (n: number) => `${n > 0 ? '+' : '−'}${formatDelta(n)}`

const StatAdded = ({ value }: { value: number | undefined }) => {
  if (value == null || value === 0) return null
  return <span className="ml-0.5 text-3xs text-muted">{formatStatAdded(value)}</span>
}

/** Inline mover deltas for card layout (avoids overflow from absolute positioning). */
const InlineDelta = ({ value, showSame = false }: { value: number | null | undefined; showSame?: boolean }) => {
  if (value == null) return null
  if (value > 0) return <span className="ml-0.5 text-3xs font-bold text-good">▲{formatDelta(value)}</span>
  if (value < 0) return <span className="ml-0.5 text-3xs font-bold text-danger">▼{formatDelta(value)}</span>
  return showSame ? <span className="ml-0.5 text-3xs text-faint">–</span> : null
}

type RankingsCellContext = {
  categoryKeys: string[]
  isStandings: boolean
  mode: 'averages' | 'totals'
}

function getRankingCellDisplay(
  team: RankingStats,
  columnKey: string,
  ctx: RankingsCellContext,
): string | number | undefined {
  const { categoryKeys, isStandings, mode } = ctx
  const isCategoryColumn = categoryKeys.includes(columnKey)
  const value = isCategoryColumn
    ? (isStandings ? team.stats?.[columnKey] : team.category_ranks?.[columnKey])
    : (team[columnKey as keyof RankingStats] as number)

  if (typeof value !== 'number') return value

  if (isCategoryColumn && !isStandings) return value
  // A percentage is the same rate in totals mode, so it keeps the averages
  // formatting instead of collapsing to "0.5".
  if (isCategoryColumn && isStandings && (mode === 'averages' || PERCENTAGE_CATEGORIES.has(columnKey))) {
    return formatAverageValue(columnKey, value)
  }
  if (columnKey === 'gp') return value
  return value % 1 === 0 ? value.toString() : value.toFixed(1)
}

const RANKINGS_URL_SCHEMA = {
  from: isoDateParam(),
  to: isoDateParam(),
  mode: enumParam(['averages', 'totals'] as const, 'averages'),
  view: enumParam(['standings', 'rankings'] as const, 'rankings'),
  sort: stringParam('total_points'),
  order: enumParam(['asc', 'desc'] as const, 'desc'),
}

/** Compact header toggles so the table can sit near the top of the page. */
const RANKINGS_HEADER_TOGGLE_BTN =
  'flex h-8 items-center justify-center rounded-md px-2.5 text-xs font-semibold leading-none transition-colors whitespace-nowrap'

const PERIOD_DAYS: Partial<Record<TimePeriod, number>> = { last_7: 7, last_15: 15, last_30: 30 }

const Rankings = () => {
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

  if (isLoading || summaryLoading) return mobile ? <PhoneRankingsSkeleton /> : <RankingsSkeleton />
  // A custom-range failure (e.g. no data for that window) shouldn't blow away
  // the whole page — the date controls and default-season data stay usable;
  // only a failure on the default (no range) query is page-fatal.
  if (error && !isDateRangeActive) return <ErrorMessage message={getErrorMessage(error, 'Failed to load rankings')} />

  const rawRankings = mode === 'averages'
    ? (data?.averages_rankings || [])
    : (data?.totals_rankings || [])

  // This league's actual scoring categories (e.g. FG%, FT%, 3PM, ... or
  // whatever ESPN's league settings resolve to — see backend
  // resolve_ranking_categories), put in the app-wide stat order. TOTAL_POINTS
  // is handled separately as the fixed "Total" column.
  const categoryKeys = orderCategories((data?.categories || []).filter(c => c !== 'TOTAL_POINTS'))

  const getSortValue = (team: RankingStats) => {
    if (categoryKeys.includes(sortBy)) {
      return viewMode === 'rankings' ? team.category_ranks?.[sortBy] : team.stats?.[sortBy]
    }
    return team[sortBy as keyof RankingStats]
  }

  const rankings = [...rawRankings].sort((a, b) => {
    const aValue = getSortValue(a)
    const bValue = getSortValue(b)
    if (typeof aValue === 'number' && typeof bValue === 'number') {
      return sortOrder === 'asc' ? aValue - bValue : bValue - aValue
    }
    const aTeamName = a.team.team_name.toLowerCase()
    const bTeamName = b.team.team_name.toLowerCase()
    if (aTeamName < bTeamName) return sortOrder === 'asc' ? -1 : 1
    if (aTeamName > bTeamName) return sortOrder === 'asc' ? 1 : -1
    return 0
  })

  const isStandings = viewMode === 'standings'

  const hasMoves = !isDateRangeActive && (rankChanges?.teams.length ?? 0) > 0
  const movesShown = hasMoves && showMoves
  const movesByTeam = new Map<number, TeamRankChange>(
    movesShown ? rankChanges!.teams.map(t => [t.team_id, t]) : []
  )

  const columns = [
    { key: 'rank', label: 'Rank', sortable: true },
    { key: 'team', label: 'Team', sortable: true },
    ...categoryKeys.map(key => ({ key, label: key, sortable: true })),
    { key: 'total_points', label: 'Total', sortable: true },
    { key: 'gp', label: 'GP', sortable: true },
  ]

  const cellCtx: RankingsCellContext = { categoryKeys, isStandings, mode }
  // Standings cells are raw stats: the ▲/▼ beside one is places moved in that
  // category (a roto point is a place), and in Totals a grey "+n" is the stat
  // added (PTS +118). Averages barely move, so no "+n" there.
  const showStatAdded = isStandings && mode === 'totals'
  // "4837 +125▼1" flows inline, so those columns take less padding to keep GP on screen.
  const compactCategoryCells = showStatAdded && movesShown

  const titleWord = isStandings ? 'Standings' : 'Rankings'
  const modeLabel = mode === 'averages' ? 'Averages' : 'Totals'

  const hasDateMismatch = data && isDateRangeActive && (
    (data.actual_start_date && data.actual_start_date !== data.date_range_start) ||
    (data.actual_end_date && data.actual_end_date !== data.date_range_end)
  )

  const rangeLabel = isDateRangeActive ? `${formatDate(appliedDates.startDate!)} – ${formatDate(appliedDates.endDate!)}` : ''

  const liveNote = averagesNote(data?.live, mode)
  // A range that ends today: its live note replaces the "closest available data" one.
  const rangeNote = isDateRangeActive ? liveRangeNote(data?.live, data?.actual_start_date, data?.actual_end_date) : null
  const legend = isStandings
    ? standingsMoversLegend(rankChanges?.live, mode === 'totals')
    : moversLegend(rankChanges?.live)

  const activePeriod: TimePeriod = (() => {
    if (!appliedDates.startDate || !appliedDates.endDate) return 'season'
    if (appliedDates.startDate === appliedDates.endDate && appliedDates.startDate === lastNightDate) return 'last_night'
    if (appliedDates.endDate === today) {
      const match = (Object.keys(PERIOD_DAYS) as TimePeriod[]).find(
        (key) => appliedDates.startDate === presetRangeStart(PERIOD_DAYS[key]!, summary?.season_start),
      )
      if (match) return match
    }
    return 'custom'
  })()
  const customRange: CustomDateRange | null =
    activePeriod === 'custom' && appliedDates.startDate && appliedDates.endDate
      ? { start: appliedDates.startDate, end: appliedDates.endDate }
      : null

  const seasonStrip = summary ? (
    <div className="flex max-w-full flex-wrap items-center gap-1.5 normal-case tracking-normal">
      <div className={`flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 ${COUNTER.pace.box}`}>
        <span className={`flex h-6 w-6 items-center justify-center rounded-full text-sm ${COUNTER.pace.icon}`} aria-hidden="true">⚡</span>
        <span className="text-3xs font-semibold uppercase tracking-wide text-on-chip-amber">NBA Avg Pace</span>
        <span className={`text-sm font-bold tabular-nums leading-none ${COUNTER.pace.value}`}>
          {summary.nba_avg_pace == null ? '—' : summary.nba_avg_pace.toFixed(1)}
        </span>
      </div>
      <div className={`flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 ${COUNTER.days.box}`}>
        <span className={`flex h-6 w-6 items-center justify-center rounded-full text-sm ${COUNTER.days.icon}`} aria-hidden="true">📅</span>
        <span className="text-3xs font-semibold uppercase tracking-wide text-on-chip-emerald">Days Remaining</span>
        <span className={`text-sm font-bold tabular-nums leading-none ${COUNTER.days.value}`}>
          {summary.nba_game_days_left ?? 0}
        </span>
      </div>
    </div>
  ) : null

  const shareButton = (variant: 'onBlue' | 'neutral') => rankings.length > 0 && (
    <ShareCardButton
      title={isStandings ? 'Roto Standings' : 'Roto Rankings'}
      variant={variant}
      highlightOption={myTeamId !== null}
      renderCard={({ dark, highlightMyTeam }) => (
        <RankingsShareCard
          dark={dark}
          rows={rankings}
          categories={categoryKeys}
          view={viewMode}
          mode={mode}
          rangeLabel={rangeLabel || undefined}
          asOf={formatAsOf(data?.data_date)}
          highlightTeamId={highlightMyTeam ? myTeamId : null}
          moves={movesShown ? movesByTeam : undefined}
          live={data?.live}
        />
      )}
    />
  )

  if (mobile) {
    // Phone view: same state, data and controls, laid out for a phone.
    const explainer = (isStandings
      ? `${mode === 'averages' ? 'Per-game averages' : 'Season totals'}, exactly as ESPN reports them. Rank and Total still reflect roto scoring.`
      : (showCards
        ? 'Each category shows the team\'s rank within that category. Use Sort below to reorder.'
        : 'Each category cell shows the team\'s rank within that category. Tap column headers to sort.'))
        + (hasMoves ? ` ${legend}` : '')
    return (
      <RankingsMobile
        title={`Team ${titleWord} (${modeLabel})`}
        explainer={explainer}
        dataDate={data?.data_date}
        espnUpdatedAt={summary?.espn_updated_at}
        live={data?.live}
        liveNote={averagesNote(data?.live, mode, true)}
        share={shareButton('neutral')}
        layout={layout}
        onLayout={setLayout}
        view={viewMode}
        onView={setViewMode}
        mode={mode}
        onMode={setMode}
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
        appliedRangeLabel={rangeLabel}
        mismatchNote={rangeNote ?? (hasDateMismatch
          ? `Note: closest available data used - showing ${formatDate(data!.actual_start_date!)} - ${formatDate(data!.actual_end_date!)}`
          : undefined)}
        rangeError={error && isDateRangeActive ? getErrorMessage(error, 'Could not load rankings for this date range.') : undefined}
        hasMoves={hasMoves}
        showMoves={showMoves}
        onToggleMoves={() => setShowMoves(!showMoves)}
        pace={summary?.nba_avg_pace}
        daysLeft={summary?.nba_game_days_left}
        rankings={rankings}
        categoryKeys={categoryKeys}
        movesByTeam={movesByTeam}
        cellDisplay={(t, key) => getRankingCellDisplay(t, key, cellCtx)}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSort={handleSort}
        onSortBy={handleSort}
        onToggleOrder={() => setSortOrder(o => (o === 'asc' ? 'desc' : 'asc'))}
        isMyTeam={isMyTeam}
      />
    )
  }

  const onToggle = ON_BAR.on
  const offToggle = ON_BAR.off

  return (
    <div className="mx-auto min-w-0 max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
      <Card look="raised" className="min-w-0">
        <div className="rounded-t-lg border-b border-accent-deep bg-gradient-to-r from-brand-from to-accent-hover">
        <div className="flex min-w-0 flex-col gap-2 px-3 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Heading size="base" className="text-white shrink-0">
              Team {titleWord} ({modeLabel})
            </Heading>
            <div className="inline-flex shrink-0 gap-1 rounded-lg bg-accent-deep/40 p-0.5" role="group" aria-label="Layout">
              <button type="button" onClick={() => setLayout('table')} className={`${RANKINGS_HEADER_TOGGLE_BTN} ${showTable ? onToggle : offToggle}`}>
                Full table
              </button>
              <button type="button" onClick={() => setLayout('cards')} className={`${RANKINGS_HEADER_TOGGLE_BTN} ${showCards ? onToggle : offToggle}`}>
                Team cards
              </button>
            </div>
            <div className="inline-flex shrink-0 gap-1 rounded-lg bg-accent-deep/40 p-0.5" role="group" aria-label="Show">
              <button type="button" onClick={() => setViewMode('standings')} className={`${RANKINGS_HEADER_TOGGLE_BTN} ${isStandings ? onToggle : offToggle}`}>
                Standings
              </button>
              <button type="button" onClick={() => setViewMode('rankings')} className={`${RANKINGS_HEADER_TOGGLE_BTN} ${!isStandings ? onToggle : offToggle}`}>
                Rankings
              </button>
            </div>
            <div className="inline-flex shrink-0 gap-1 rounded-lg bg-accent-deep/40 p-0.5" role="group" aria-label="Values">
              <span className="sr-only">Values</span>
              <button type="button" onClick={() => setMode('averages')} className={`${RANKINGS_HEADER_TOGGLE_BTN} ${mode === 'averages' ? onToggle : offToggle}`}>
                Averages
              </button>
              <button type="button" onClick={() => setMode('totals')} className={`${RANKINGS_HEADER_TOGGLE_BTN} ${mode === 'totals' ? onToggle : offToggle}`}>
                Totals
              </button>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {shareButton('onBlue')}
              {(data?.data_date || summary?.espn_updated_at || data?.live?.active) && (
                data?.data_date
                  ? <DataDateBadge dataDate={data.data_date} />
                  : <LiveBadge live={data?.live} espnUpdatedAt={summary?.espn_updated_at} className="!text-on-accent-soft" />
              )}
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className={`min-w-0 max-w-full [&_.pr-period]:max-w-full ${ON_BAR.periods}`}>
              <TimePeriodSelector
                appearance="plain"
                popover
                showLastNight
                value={activePeriod}
                onChange={handlePeriod}
                customRange={customRange}
                onCustomRangeChange={handleCustomRange}
              />
            </div>
            {hasMoves && (
              <Button
                variant="on-dark"
                size="bare"
                onClick={() => setShowMoves(!showMoves)}
                className="inline-flex h-8 shrink-0 items-center gap-1 border border-white/45 px-2.5 text-xs font-semibold text-white"
              >
                <span aria-hidden="true" className="text-4xs leading-none">
                  <span className={ON_BAR.up}>▲</span>
                  <span className={ON_BAR.down}>▼</span>
                </span>
                {showMoves ? 'Hide movers' : 'Show movers'}
              </Button>
            )}
            <div className="ml-auto shrink-0">{seasonStrip}</div>
          </div>
        </div>
          {liveNote && (
            <p className="px-3 pb-2 text-xs text-on-accent-soft">{liveNote}</p>
          )}
          {dateError && (
            <p className={`px-3 pb-2 text-sm ${ON_BAR.down}`}>{dateError}</p>
          )}
        </div>

        {rangeNote && <LiveRangeNote live={data?.live} text={rangeNote} />}
        {!rangeNote && hasDateMismatch && (
          <div className="px-6 py-2 bg-tint-amber border-b border-line-amber text-sm text-warning-strong">
            Note: closest available data used - showing {formatDate(data!.actual_start_date!)} - {formatDate(data!.actual_end_date!)}
          </div>
        )}

        {error && isDateRangeActive && (
          <div className="px-6 py-2 bg-tint-red border-b border-line-red text-sm text-danger-strong">
            {getErrorMessage(error, 'Could not load rankings for this date range.')}
          </div>
        )}

        {showCards ? (
          <div className="border-t border-line bg-well px-4 py-3 space-y-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <label htmlFor="rankings-mobile-sort" className="text-xs font-medium text-ink-4">
                  Sort by
                </label>
                <Select
                  id="rankings-mobile-sort"
                  value={sortBy}
                  onChange={e => handleSort(e.target.value)}
                  className="w-full min-w-0 shadow-sm"
                >
                  {columns
                    .filter(c => c.sortable)
                    .map(c => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                </Select>
              </div>
              <Button
                variant="raised"
                onClick={() => setSortOrder(o => (o === 'asc' ? 'desc' : 'asc'))}
                className="border-line-strong text-ink-2 shrink-0 font-medium"
                aria-label={sortOrder === 'asc' ? 'Sort ascending' : 'Sort descending'}
              >
                {sortOrder === 'asc' ? '↑ Asc' : '↓ Desc'}
              </Button>
            </div>
          </div>
        ) : null}

        {showCards ? (
          <div className="-mx-4 max-h-[70vh] overflow-y-auto px-4 pb-4 pt-1 [scrollbar-width:thin]">
            <ul className="space-y-3">
              {rankings.map((teamRow: RankingStats, index: number) => {
                const move = movesByTeam.get(teamRow.team.team_id)
                const my = isMyTeam(teamRow.team.team_id)
                const totalVal = getRankingCellDisplay(teamRow, 'total_points', cellCtx)
                const gpVal = getRankingCellDisplay(teamRow, 'gp', cellCtx)
                return (
                  <li
                    key={teamRow.team.team_id}
                    className={`rounded-lg border border-line bg-surface p-3 shadow-sm ${
                      my ? 'ring-2 ring-focus ring-offset-1 ring-offset-surface' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-start gap-2 gap-y-1 border-b border-line-soft pb-2">
                      <div className="shrink-0 text-sm font-bold text-accent">
                        <span className="inline-flex items-baseline">
                          #{teamRow.rank || index + 1}
                          <InlineDelta value={move?.rank_delta} showSame />
                        </span>
                      </div>
                      <div className={`min-w-0 flex-1 ${TEAM_NAME_CELL_CLASS}`}>
                        <div className={TEAM_NAME_BOX_CLASS}>
                          <Link
                            to={`/team/${teamRow.team.team_id}`}
                            className="text-sm font-semibold text-link hover:text-on-chip-blue hover:underline"
                          >
                            {wrapFriendlyName(teamRow.team.team_name)}
                          </Link>
                          <MyTeamMark teamId={teamRow.team.team_id} />
                        </div>
                      </div>
                      <div className="flex w-full shrink-0 justify-between gap-3 text-xs sm:w-auto sm:flex-col sm:items-end sm:justify-start">
                        <div className="text-right">
                          <div className="text-3xs font-semibold uppercase tracking-wide text-muted">Total</div>
                          <div className="inline-flex items-baseline font-semibold text-ink">
                            {totalVal}
                            {move && <InlineDelta value={move.total_delta} showSame />}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-3xs font-semibold uppercase tracking-wide text-muted">GP</div>
                          <div className="inline-flex items-baseline font-semibold text-ink">
                            {gpVal}
                            {move && move.gp_delta != null && (
                              <span className="ml-0.5 text-3xs text-muted">+{move.gp_delta}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-2">
                      {categoryKeys.map(catKey => {
                        const display = getRankingCellDisplay(teamRow, catKey, cellCtx)
                        const catDelta = move ? move.categories[catKey] : undefined
                        const statAdded = showStatAdded ? move?.stat_deltas?.[catKey] : undefined
                        return (
                          <div
                            key={catKey}
                            className="rounded border border-line-soft bg-well px-1.5 py-1"
                          >
                            <div className="text-3xs font-semibold uppercase tracking-wide text-muted">{catKey}</div>
                            <div className="inline-flex flex-wrap items-baseline text-xs font-medium text-ink">
                              {display}
                              <StatAdded value={statAdded} />
                              {catDelta !== undefined && <InlineDelta value={catDelta} />}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        ) : (
        <Table size="xl" lines tall boxClassName="max-w-full">
          <thead className="z-30">
            <tr>
              {columns.map((column) => (
                <SortHeader
                  key={column.key}
                  active={sortBy === column.key}
                  dir={sortOrder}
                  onSort={() => handleSort(column.key)}
                  mark={ARROWS}
                  className={`hover:bg-sunken-2 ${column.key === 'gp' ? 'border-l-2 border-line-strong' : ''} ${column.key === 'rank' ? 'px-3 sm:px-6' : ''} ${
                    compactCategoryCells && categoryKeys.includes(column.key) ? 'sm:px-3' : ''
                  } ${
                    column.key === 'team' ? 'px-3 sm:px-6 sticky left-0 z-20 bg-sunken shadow-pinned' : ''
                  }`}
                >
                  {column.label}
                </SortHeader>
              ))}
            </tr>
          </thead>
          <tbody className="bg-surface divide-y divide-line">
            {rankings.map((team: RankingStats, index: number) => (
              <tr key={team.team.team_id} className="group hover:bg-row-blue transition-colors duration-150 border-b border-line-soft">
                <td className="px-3 sm:px-6 font-bold text-accent">
                  <span className="relative">
                    #{team.rank || index + 1}
                    <Delta value={movesByTeam.get(team.team.team_id)?.rank_delta} showSame />
                  </span>
                </td>
                <td className={`${TEAM_NAME_CELL_CLASS} sticky left-0 z-10 bg-surface group-hover:bg-tint-blue ${isMyTeam(team.team.team_id) ? 'shadow-mine-pinned' : 'shadow-pinned'}`}>
                  <div className={TEAM_NAME_BOX_CLASS}>
                    <Link
                      to={`/team/${team.team.team_id}`}
                      className="text-accent hover:text-accent-hover font-semibold transition-colors duration-150 hover:underline"
                    >
                      {wrapFriendlyName(team.team.team_name)}
                    </Link>
                    <MyTeamMark teamId={team.team.team_id} />
                  </div>
                </td>
                {columns.slice(2).map((column) => {
                  const move = movesByTeam.get(team.team.team_id)
                  const isCategoryColumn = categoryKeys.includes(column.key)
                  const display = getRankingCellDisplay(team, column.key, cellCtx)

                  return (
                    <td key={column.key} className={`font-medium ${column.key === 'gp' ? 'border-l-2 border-line-strong' : ''} ${compactCategoryCells && isCategoryColumn ? 'sm:px-3' : ''}`}>
                      <span className="relative">
                        {display}
                        {move && isCategoryColumn && (
                          // Totals standings: "+118▲1" is too wide to hang off the edge, so it flows inline.
                          <span className={showStatAdded ? 'ml-0.5 whitespace-nowrap' : `${DELTA_CLASS} whitespace-nowrap`}>
                            {showStatAdded && <StatAdded value={move.stat_deltas?.[column.key]} />}
                            <InlineDelta value={move.categories[column.key]} />
                          </span>
                        )}
                        {move && column.key === 'total_points' && <Delta value={move.total_delta} showSame />}
                        {move && column.key === 'gp' && move.gp_delta != null && (
                          <span className={`${DELTA_CLASS} text-muted`}>+{move.gp_delta}</span>
                        )}
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </Table>
        )}
        <p className="px-4 py-2 text-xs text-muted">
          {isStandings
            ? `${mode === 'averages' ? 'Per-game averages' : 'Season totals'}, exactly as ESPN reports them. Rank and Total still reflect roto scoring.`
            : showCards
              ? 'Each category shows the team\'s rank within that category. Use Sort above to reorder.'
              : 'Each category cell shows the team\'s rank within that category. Click column headers to sort.'}
          {hasMoves && ` ${legend}`}
        </p>
      </Card>
    </div>
  )
}

export default Rankings
