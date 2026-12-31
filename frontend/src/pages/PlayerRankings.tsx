import { useCallback } from 'react'
import { PageWeightsPanel } from '../components/playerRankings/CategoryWeightsPanel'
import { RankingsTable } from '../components/playerRankings/RankingsTable'
import {
fantasyTeamAbbrev,
minutesValue, type SortCol
} from '../components/playerRankings/rankingsTableShared'
import { RankingsLockControls, RankingsLockSettings } from '../components/playerRankings/RankingsLockControls'
import LoadingSpinner from '../components/LoadingSpinner'
import { FantasyTeamMenu } from '../components/playerRankings/FantasyTeamMenu'
import { HideColumns } from '../components/playerRankings/HideColumns'
import { PLAYER_LOCKS_COLUMN } from '../components/playerRankings/rankingColumns'
import { NbaTeamFilter } from '../components/playerRankings/NbaTeamFilter'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import TimePeriodSelector from '../components/TimePeriodSelector'
import { CoverageNotice } from '../components/DateRangePicker'
import { formatShort } from '../utils/dateRange'
import { PositionFilter, Heading, Button, SearchInput, useAnnounce } from '../ui'
import PlayerRankingsMobile from '../mobile/pages/playerRankings/PlayerRankingsMobile'
import '../mobile/pages/playerRankings/playerRankings.css'
import { ALL_POSITIONS, usePlayerRankingsPage } from '../hooks/usePlayerRankingsPage'


export default function PlayerRankings() {
  const {
    period, setPeriod, customRange, setCustomRange, playersData, isLoading, error, teams, myTeamId, isMyTeam,
    abbrevById, players, categories, rawColumns, calcMode, setCalcMode, displayMode, setDisplayMode, minGp, setMinGp, minMin,
    setMinMin, positionsPicked, setPositionsPicked, setNbaTeams, nbaTeams, setFantasyTeam, fantasyTeam,
    pageWeights, displayLimit, setDisplayLimit, lockedPlayers, setLockedPlayers, locksEnabled, setLocksEnabled,
    alwaysShowLocks, setAlwaysShowLocks, lockedOnly, setLockedOnly, toggleLock, setHiddenColumns, hiddenColumnSet,
    columnShown, toggleColumn, setColumnGroupHidden, search, setSearch, resultsRef, searchQuery,
    sortCol, setSortCol, sortAsc, setSortAsc, hasEnabledLocks, hasCalculated, pendingPeriod, mobile,
    handleReset, isPunted, showGain, extraCount, sortedPlayers, searchSummary, handleSort, fmt, columnGroups,
    rawDisplay,
  } = usePlayerRankingsPage()

  const fantasyAbbrev = useCallback((teamId: number) => fantasyTeamAbbrev(teamId, abbrevById), [abbrevById])

  useAnnounce(isLoading ? null : `${sortedPlayers.length} players`, 900)

  if (isLoading && !hasEnabledLocks) return <LoadingSpinner />
  if (error && !hasEnabledLocks) return <ErrorMessage message={getErrorMessage(error, 'Failed to load players.')} />
  const loadMessage = error ? getErrorMessage(error, 'Failed to load players.') : pendingPeriod ? 'Loading period stats…' : undefined
  const onToggleLock = locksEnabled && columnShown(PLAYER_LOCKS_COLUMN) ? toggleLock : undefined
  const lockSettings = (
    <RankingsLockSettings
      enabled={locksEnabled}
      alwaysShow={alwaysShowLocks}
      onEnabledChange={enabled => {
        setLocksEnabled(enabled)
        if (!enabled) setLockedOnly(false)
      }}
      onAlwaysShowChange={setAlwaysShowLocks}
    />
  )
  const lockControls = locksEnabled && (
    <RankingsLockControls
      count={lockedPlayers.length}
      only={lockedOnly}
      alwaysShow={alwaysShowLocks}
      onToggleOnly={() => setLockedOnly(current => !current)}
      onClear={() => {
        setLockedPlayers([])
        setLockedOnly(false)
      }}
    />
  )

  const weightsPanel = (
    <PageWeightsPanel
      id="rankings"
      categories={categories}
      page={pageWeights}
      defaultOpen
      note="Rank and total Z in this table follow these sliders. Set a category to 0, or tap punt, to leave it out."
    />
  )

  if (mobile) {
    return (
      <PlayerRankingsMobile
        search={search}
        onSearchChange={setSearch}
        searchActive={!!searchQuery}
        searchSummary={searchSummary}
        extraCount={extraCount}
        hasCalculated={hasCalculated}
        rows={sortedPlayers}
        lockedOnly={lockedOnly}
        lockSettings={lockSettings}
        lockControls={lockControls}
        onToggleLock={onToggleLock}
        loadMessage={loadMessage}
        showGain={showGain}
        sortCol={sortCol}
        sortAsc={sortAsc}
        onSort={(col, asc) => { setSortCol(col as SortCol); setSortAsc(asc) }}
        calcMode={calcMode}
        onCalcMode={setCalcMode}
        displayMode={displayMode}
        onDisplayMode={setDisplayMode}
        period={period}
        onPeriod={setPeriod}
        customRange={customRange}
        onCustomRange={setCustomRange}
        actualStart={playersData?.actual_start}
        actualEnd={playersData?.actual_end}
        filters={{ positions: positionsPicked, setPositions: setPositionsPicked, nbaTeams, setNbaTeams, fantasyTeam, setFantasyTeam, displayLimit, setDisplayLimit, minGp, setMinGp, minMin, setMinMin }}
        teams={teams ?? []}
        myTeamId={myTeamId}
        isMyTeam={isMyTeam}
        categories={categories}
        rawColumns={rawColumns}
        weightsPanel={weightsPanel}
        playersLoaded={players.length}
        onReset={handleReset}
        isPunted={isPunted}
        fantasyAbbrev={fantasyAbbrev}
        minutesText={ranked => ranked.player.stats.gp > 0 ? fmt(minutesValue(ranked, displayMode), displayMode === 'totals' ? 0 : 1) : '—'}
        rawText={rawDisplay}
        columnGroups={columnGroups}
        hiddenColumns={hiddenColumnSet}
        onToggleColumn={toggleColumn}
        onSetColumnsHidden={setColumnGroupHidden}
        onShowAllColumns={() => setHiddenColumns([])}
      />
    )
  }

  return (
    <div className="min-h-screen bg-sunken p-4">
      <div className="max-w-screen-2xl mx-auto">
        <Heading as="h1" size="page" className="mb-4 sm:mb-6">Player Rankings</Heading>

        <section className="pr-filters mr-root" aria-label="Player ranking filters">
          <div className="pr-rank">
            <ModeControl label="Calc mode" tone="mr-pr-calc" value={calcMode} onChange={setCalcMode} />
            <ModeControl label="Display mode" tone="mr-pr-disp" value={displayMode} onChange={setDisplayMode} />
            <div className="pr-header-actions">
              <button type="button" className="pr-reset" onClick={handleReset}>Reset</button>
              {lockSettings}
            </div>
          </div>

          <div className="pr-block">
            <span className="pr-label">Period</span>
            <div className="pr-period-line">
              <TimePeriodSelector appearance="plain" value={period} onChange={setPeriod} customRange={customRange} onCustomRangeChange={setCustomRange} showLastNight />
              {playersData?.actual_start && playersData?.actual_end && (
                <p className="pr-range">
                  Showing {playersData.actual_start === playersData.actual_end
                    ? formatShort(playersData.actual_start)
                    : `${formatShort(playersData.actual_start)} – ${formatShort(playersData.actual_end)}`}
                </p>
              )}
              {period === 'last_night' && (
                <p className="pr-range" data-testid="last-night-note">
                  Z here compares that night's players with each other. Box Scores measures the same game against the season.
                </p>
              )}
            </div>
          </div>

          <div className="pr-players">
            <PositionFilter options={ALL_POSITIONS} selected={positionsPicked} onChange={setPositionsPicked} />
            <div className="pr-nba">
              <span className="pr-label">NBA team</span>
              <NbaTeamFilter selected={nbaTeams} onChange={setNbaTeams} />
            </div>
            <div className="pr-fantasy-menu">
              <span className="pr-label">Fantasy team</span>
              <FantasyTeamMenu
                value={fantasyTeam}
                onChange={setFantasyTeam}
                teams={teams ?? []}
                myTeamId={myTeamId}
                isMyTeam={isMyTeam}
              />
            </div>
            <label className="pr-field">
              <span className="pr-label">Min GP</span>
              <input
                type="number"
                min={0}
                value={minGp}
                onChange={e => setMinGp(Math.max(0, Number(e.target.value)))}
                className="pr-num"
              />
            </label>
            <label className="pr-field">
              <span className="pr-label">Min MPG</span>
              <input
                type="number"
                min={0}
                value={minMin}
                onChange={e => setMinMin(Math.max(0, Number(e.target.value)))}
                className="pr-num"
              />
            </label>
            <div className="pr-show">
              <span className="pr-label">Show</span>
              <div className="mr-seg mr-sm mr-fit pr-show-seg" role="group" aria-label="Show">
                {[50, 100, 150, 200].map(n => (
                  <button key={n} type="button" className="mr-seg-btn" aria-pressed={displayLimit === n} onClick={() => setDisplayLimit(n)}>
                    Top {n}
                  </button>
                ))}
                <button type="button" className="mr-seg-btn" aria-pressed={displayLimit === null} onClick={() => setDisplayLimit(null)}>
                  All
                </button>
              </div>
            </div>
          </div>

          {weightsPanel}
          <div className="pr-top-search">
            <SearchInput value={search} onChange={setSearch} label="Search players" placeholder="Search players…" className="w-full sm:max-w-md pr-search" inputClassName="py-2.5 text-base sm:py-2 sm:text-sm" />
            {searchQuery && playersData && !lockedOnly && (
              <p className="pr-search-note" aria-live="polite">
                {searchSummary}{extraCount > 0 && ` · ${extraCount} locked also shown`}
                {sortedPlayers.length > 0 && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      onClick={() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                      className="pr-view-results"
                    >
                      View results ↓
                    </button>
                  </>
                )}
              </p>
            )}
          </div>
        </section>

        <HideColumns
          groups={columnGroups}
          hidden={hiddenColumnSet}
          onToggle={toggleColumn}
          onSetHidden={setColumnGroupHidden}
          onShowAll={() => setHiddenColumns([])}
        />

        {period === 'custom' && customRange && (
          <CoverageNotice
            requestedStart={customRange.start}
            requestedEnd={customRange.end}
            actualStart={playersData?.actual_start}
            actualEnd={playersData?.actual_end}
          />
        )}

        {lockControls}
        {loadMessage && <p className="pr-lock-load" role="status">{loadMessage}</p>}

        {hasCalculated && sortedPlayers.length === 0 && (
          <div className="text-center text-faint py-16">
            {searchQuery ? (
              <>
                No players match “{search.trim()}” with the current filters.{' '}
                <Button variant="link" onClick={() => setSearch('')}>Clear search</Button>
              </>
            ) : 'No players match the current filters.'}
          </div>
        )}

        {hasCalculated && sortedPlayers.length > 0 && (
          <div ref={resultsRef}>
            <RankingsTable
              rows={sortedPlayers}
              categories={categories}
              rawColumns={rawColumns}
              sortCol={sortCol}
              sortAsc={sortAsc}
              onSort={handleSort}
              showGain={showGain}
              displayMode={displayMode}
              isPunted={isPunted}
              columnShown={columnShown}
              fantasyAbbrev={fantasyAbbrev}
              isMyTeam={isMyTeam}
              onToggleLock={onToggleLock}
            />
          </div>
        )}
      </div>
    </div>
  )
}

const RANK_MODES = [
  { value: 'totals', label: 'Totals' },
  { value: 'per_game', label: 'Per Game' },
] as const

function ModeControl({
  label,
  tone,
  value,
  onChange,
}: {
  label: string
  tone: string
  value: 'totals' | 'per_game'
  onChange: (mode: 'totals' | 'per_game') => void
}) {
  return (
    <div className="pr-mode">
      <span className="pr-label">{label}</span>
      <div className={`mr-seg mr-sm mr-fit ${tone}`}>
        {RANK_MODES.map(mode => (
          <button
            key={mode.value}
            type="button"
            className="mr-seg-btn"
            aria-pressed={value === mode.value}
            onClick={() => onChange(mode.value)}
          >
            {mode.label}
          </button>
        ))}
      </div>
    </div>
  )
}

