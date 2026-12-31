import { Link } from 'react-router'
import { useRankingsPage, PERIOD_DAYS } from '../hooks/useRankingsPage'
import { RankingsSkeleton } from '../components/PageSkeleton'
import { PhoneRankingsSkeleton } from '../mobile/PhoneSkeletons'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import { orderCategories } from '../utils/statOrder'
import type { RankingStats, TeamRankChange, TimePeriod, CustomDateRange } from '../types/api'
import { getRankingCellDisplay, heatNote, type RankingsCellContext, sortRankings } from '../utils/rankingsTable'
import { standingsHeat } from '../utils/standingsHeatmap'
import { heatCellStyle } from '../utils/colorUtils'
import { useIsDarkTheme } from '../hooks/useIsDarkTheme'
import { averagesNote, liveMoment } from '../utils/live'
import { heatmapLegend, liveRangeNote, standingsMoversLegend, moversLegend } from '../utils/liveTonight'
import { presetRangeStart } from '../utils/dateRange'
import { COUNTER, ON_BAR } from './rankings.tones'
import { ShareCardButton } from '../components/share/ShareCardButton'
import { RankingsShareCard } from '../components/share/RankingsShareCard'
import { formatAsOf } from '../components/share/shareCardFormat'
import { RankingsMobile } from '../mobile/pages/rankings/RankingsMobile'
import { Card, Heading, Button, Select, Table, SortHeader, RowButton, ARROWS } from '../ui'
import DataDateBadge from '../components/DataDateBadge'
import LiveBadge from '../components/live/LiveBadge'
import TimePeriodSelector from '../components/TimePeriodSelector'
import LiveRangeNote from '../components/live/LiveRangeNote'
import { InlineDelta, StatAdded, Delta, DELTA_CLASS } from '../components/rankings/Deltas'
import { HeatValue } from '../components/rankings/HeatValue'
import HeatmapStatsSwitch from '../components/team/HeatmapStatsSwitch'
import { TEAM_NAME_CELL_CLASS, TEAM_NAME_BOX_CLASS, wrapFriendlyName } from '../utils/wrapName'
import { MyTeamMark } from '../components/MyTeamMark'
import '../mobile/pages/playerRankings/playerRankings.css'

const formatDate = (d: string) =>
  new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/** Compact header toggles so the table can sit near the top of the page. */
const RANKINGS_HEADER_TOGGLE_BTN =
  'flex h-8 items-center justify-center rounded-md px-2.5 text-xs font-semibold leading-none transition-colors whitespace-nowrap'

/** Line between heatmap cells. A shadow, not a border: a border would cut the spotlight frame at every cell. */
const HEAT_RULE = 'shadow-[inset_1px_0_0_var(--ui-line)]'

/** Frame around the spotlighted team's row, drawn by its cells so a colored one does not cover it. */
const SPOT = {
  first: 'shadow-[inset_3px_0_0_var(--ui-ink),inset_0_2px_0_var(--ui-ink),inset_0_-2px_0_var(--ui-ink)]',
  cell: 'shadow-[inset_0_2px_0_var(--ui-ink),inset_0_-2px_0_var(--ui-ink)]',
  last: 'shadow-[inset_-3px_0_0_var(--ui-ink),inset_0_2px_0_var(--ui-ink),inset_0_-2px_0_var(--ui-ink)]',
}

const Rankings = () => {
  const isDark = useIsDarkTheme()
  const {
    heatmap, setHeatmap, heatOn, spotlightId, toggleSpotlight, rangeHasTonight,
    isMyTeam, myTeamId, mobile, sortBy, sortOrder, setSortOrder, mode, setMode, viewMode, setViewMode, today, summary,
    summaryLoading, startDate, endDate, dateError, appliedDates, isDateRangeActive, setStartDate, setEndDate,
    fillDates, applyDates, clearDates, data, error, isLoading, showMoves, setShowMoves, layout, setLayout, showCards,
    showTable, rankChanges, lastNightDate, handlePeriod, handleCustomRange, handleSort,
  } = useRankingsPage()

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

  const rankings = sortRankings(rawRankings, sortBy, sortOrder, categoryKeys, viewMode)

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
  const heat = heatOn ? standingsHeat(rawRankings, categoryKeys) : null
  const heatStyle = (teamId: number, key: string) =>
    heat ? heatCellStyle(heat.get(teamId)?.[key] ?? 0.5, isDark) : undefined
  // Games added beside a GP. Movers belong to the season, but a range that reaches tonight still shows these.
  const gpMoves = rangeHasTonight && liveMoment(rankChanges?.live) ? rankChanges!.teams : [...movesByTeam.values()]
  const gpAddedOf = (teamId: number) => gpMoves.find(t => t.team_id === teamId)?.gp_delta ?? null
  // Standings cells are raw stats: the ▲/▼ beside one is places moved in that
  // category (a roto point is a place), and in Totals a grey "+n" is the stat
  // added (PTS +118). Averages barely move, so no "+n" there.
  const showStatAdded = isStandings && mode === 'totals'
  // "4837 +125▼1" flows inline, so those columns take less padding to keep GP on screen.
  const compactCategoryCells = showStatAdded && movesShown && !heatOn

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
        + (heatOn ? ` ${heatmapLegend(rankings.length, true)}` : '')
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
        // Two decimals fit a heatmap cell on a phone.
        cellDisplay={(t, key) => getRankingCellDisplay(t, key, heatOn ? { ...cellCtx, decimals: 2 } : cellCtx)}
        heatSwitch={isStandings && <HeatmapStatsSwitch on={heatmap} onChange={setHeatmap} />}
        heatStyle={heatOn ? heatStyle : undefined}
        gpAddedOf={gpAddedOf}
        spotlightId={spotlightId}
        onSpotlight={toggleSpotlight}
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
  // The team's name opens its page, so for the keyboard its place is what spotlights the row.
  const rankMark = (team: RankingStats, index: number) => {
    const place = `#${team.rank || index + 1}`
    return heatOn
      ? (
        <RowButton aria-pressed={spotlightId === team.team.team_id} aria-label={`${place}, spotlight ${team.team.team_name}`} onClick={() => toggleSpotlight(team.team.team_id)}>
          {place}
        </RowButton>
      )
      : place
  }

  return (
    <div className="mx-auto min-w-0 max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
      <Card look="raised" className="min-w-0">
        <div className="rounded-t-lg border-b border-accent-deep bg-gradient-to-r from-brand-from to-accent-hover">
        <div className="flex min-w-0 flex-col gap-2 px-3 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Heading as="h1" size="base" className="text-white shrink-0">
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
          <div role="alert" className="px-6 py-2 bg-tint-red border-b border-line-red text-sm text-danger-strong">
            {getErrorMessage(error, 'Could not load rankings for this date range.')}
          </div>
        )}

        {isStandings && (
          <div className="flex min-h-12 items-center border-b border-line px-4">
            <HeatmapStatsSwitch on={heatmap} onChange={setHeatmap} />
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
                const gpAdded = gpAddedOf(teamRow.team.team_id)
                const spotlit = spotlightId === teamRow.team.team_id
                return (
                  <li
                    key={teamRow.team.team_id}
                    onClick={heatOn ? () => toggleSpotlight(teamRow.team.team_id) : undefined}
                    className={`rounded-lg border border-line bg-surface p-3 shadow-sm ${heatOn ? 'cursor-pointer' : ''} ${
                      spotlit ? 'ring-[3px] ring-ink' : my ? 'ring-2 ring-focus ring-offset-1 ring-offset-surface' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-start gap-2 gap-y-1 border-b border-line-soft pb-2">
                      <div className="shrink-0 text-sm font-bold text-accent">
                        <span className="inline-flex items-baseline">
                          {rankMark(teamRow, index)}
                          <InlineDelta value={move?.rank_delta} showSame />
                        </span>
                      </div>
                      <div className={`min-w-0 flex-1 ${TEAM_NAME_CELL_CLASS}`}>
                        <div className={TEAM_NAME_BOX_CLASS}>
                          <Link
                            to={`/team/${teamRow.team.team_id}`}
                            onClick={e => e.stopPropagation()}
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
                            {gpAdded !== null && <span className="ml-0.5 text-3xs text-muted">+{gpAdded}</span>}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className={`mt-2 grid grid-cols-2 gap-x-2 gap-y-2 ${heatOn ? 'sm:grid-cols-4' : ''}`}>
                      {categoryKeys.map(catKey => {
                        const display = getRankingCellDisplay(teamRow, catKey, cellCtx)
                        const catDelta = move ? move.categories[catKey] : undefined
                        const statAdded = showStatAdded ? move?.stat_deltas?.[catKey] : undefined
                        if (heatOn) {
                          return (
                            <div
                              key={catKey}
                              style={heatStyle(teamRow.team.team_id, catKey)}
                              className="rounded border border-line-soft px-1.5 py-1 text-center text-xs font-medium"
                            >
                              <div className="text-3xs font-semibold uppercase tracking-wide">{catKey}</div>
                              <HeatValue value={display} note={heatNote(teamRow, catKey, move, showStatAdded)} />
                            </div>
                          )
                        }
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
        <Table aria-label="League standings" size="xl" lines tall boxClassName="max-w-full">
          <thead className="z-30">
            <tr>
              {columns.map((column) => (
                <SortHeader
                  key={column.key}
                  active={sortBy === column.key}
                  dir={sortOrder}
                  onSort={() => handleSort(column.key)}
                  mark={ARROWS}
                  align={heat && !['rank', 'team'].includes(column.key) ? 'center' : 'left'}
                  className={`hover:bg-sunken-2 ${heat && !['rank', 'team'].includes(column.key) ? 'px-1.5' : ''} ${column.key === 'gp' ? 'border-l-2 border-line-strong' : ''} ${column.key === 'rank' ? 'px-3 sm:px-6' : ''} ${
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
            {rankings.map((team: RankingStats, index: number) => {
              const spotlit = spotlightId === team.team.team_id
              return (
              <tr
                key={team.team.team_id}
                onClick={heatOn ? () => toggleSpotlight(team.team.team_id) : undefined}
                className={`group hover:bg-row-blue transition-colors duration-150 border-b border-line-soft ${heatOn ? 'cursor-pointer' : ''}`}
              >
                <td className={`px-3 sm:px-6 font-bold text-accent ${spotlit ? SPOT.first : ''}`}>
                  <span className="relative">
                    {rankMark(team, index)}
                    <Delta value={movesByTeam.get(team.team.team_id)?.rank_delta} showSame />
                  </span>
                </td>
                <th scope="row" className={`ui-row-name ${TEAM_NAME_CELL_CLASS} sticky left-0 z-10 bg-surface group-hover:bg-tint-blue ${spotlit ? SPOT.cell : isMyTeam(team.team.team_id) ? 'shadow-mine-pinned' : 'shadow-pinned'}`}>
                  <div className={TEAM_NAME_BOX_CLASS}>
                    <Link
                      to={`/team/${team.team.team_id}`}
                      onClick={e => e.stopPropagation()}
                      className={`text-accent hover:text-accent-hover transition-colors duration-150 hover:underline ${spotlit ? 'font-extrabold' : 'font-semibold'}`}
                    >
                      {wrapFriendlyName(team.team.team_name)}
                    </Link>
                    <MyTeamMark teamId={team.team.team_id} />
                  </div>
                </th>
                {columns.slice(2).map((column) => {
                  const move = movesByTeam.get(team.team.team_id)
                  const isCategoryColumn = categoryKeys.includes(column.key)
                  const display = getRankingCellDisplay(team, column.key, cellCtx)
                  const gpAdded = column.key === 'gp' ? gpAddedOf(team.team.team_id) : null
                  const frame = spotlit ? (column.key === 'gp' ? SPOT.last : SPOT.cell) : heatOn && column.key !== 'gp' ? HEAT_RULE : ''

                  if (heatOn && isCategoryColumn) {
                    return (
                      <td key={column.key} style={heatStyle(team.team.team_id, column.key)} className={`px-1.5 py-2 text-center font-medium ${frame}`}>
                        <HeatValue value={display} note={heatNote(team, column.key, move, showStatAdded)} />
                      </td>
                    )
                  }
                  if (heatOn && column.key === 'gp') {
                    return (
                      <td key={column.key} style={heatStyle(team.team.team_id, 'gp')} className={`border-l-2 border-line-strong px-1.5 py-2 text-center font-medium ${frame}`}>
                        {display}
                        {gpAdded !== null && <span className="ml-1 text-2xs font-semibold">+{gpAdded}</span>}
                      </td>
                    )
                  }

                  return (
                    <td key={column.key} className={`font-medium ${heatOn ? 'px-1.5 text-center' : ''} ${frame} ${column.key === 'gp' ? 'border-l-2 border-line-strong' : ''} ${compactCategoryCells && isCategoryColumn ? 'sm:px-3' : ''}`}>
                      <span className="relative">
                        {display}
                        {move && isCategoryColumn && (
                          // Totals standings: "+118▲1" is too wide to hang off the edge, so it flows inline.
                          <span className={showStatAdded ? 'ml-0.5 whitespace-nowrap' : `${DELTA_CLASS} whitespace-nowrap`}>
                            {showStatAdded && <StatAdded value={move.stat_deltas?.[column.key]} />}
                            <InlineDelta value={move.categories[column.key]} />
                          </span>
                        )}
                        {move && column.key === 'total_points' && (heatOn
                          ? <InlineDelta value={move.total_delta} showSame />
                          : <Delta value={move.total_delta} showSame />)}
                        {gpAdded !== null && <span className={`${DELTA_CLASS} text-muted`}>+{gpAdded}</span>}
                      </span>
                    </td>
                  )
                })}
              </tr>
              )
            })}
          </tbody>
        </Table>
        )}
        <p className="px-4 py-2 text-xs text-muted">
          {isStandings
            ? `${mode === 'averages' ? 'Per-game averages' : 'Season totals'}, exactly as ESPN reports them. Rank and Total still reflect roto scoring.`
            : showCards
              ? 'Each category shows the team\'s rank within that category. Use Sort above to reorder.'
              : 'Each category cell shows the team\'s rank within that category. Click column headers to sort.'}
          {heatOn && ` ${heatmapLegend(rankings.length)}`}
          {hasMoves && ` ${legend}`}
        </p>
      </Card>
    </div>
  )
}

export default Rankings
