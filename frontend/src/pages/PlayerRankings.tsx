import { useState, useMemo, useRef, useEffect, useTransition, useDeferredValue } from 'react'
import { usePersistedState } from '../hooks/usePersistedState'
import { useGetAllPlayersQuery, useGetLatestMovesQuery, useGetTeamsListQuery } from '../store/api/fantasyApi'
import { WeightSliders } from '../components/playerRankings/WeightSliders'
import { RankingsTable } from '../components/playerRankings/RankingsTable'
import {
  fantasyTeamAbbrev,
  getSortVal,
  minutesValue,
  playerRankKey,
  type SortCol,
} from '../components/playerRankings/rankingsTableShared'
import { useMyTeam } from '../context/MyTeamContext'
import LoadingSpinner from '../components/LoadingSpinner'
import { FantasyTeamMenu } from '../components/playerRankings/FantasyTeamMenu'
import { HideColumns } from '../components/playerRankings/HideColumns'
import { rankingColumnGroups, setColumnsHidden } from '../components/playerRankings/rankingColumns'
import { NbaTeamFilter } from '../components/playerRankings/NbaTeamFilter'
import { matchesNbaTeam, parseNbaTeams } from '../components/playerRankings/nbaTeams'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import TimePeriodSelector from '../components/TimePeriodSelector'
import { CoverageNotice } from '../components/DateRangePicker'
import { formatShort } from '../utils/dateRange'
import { normalizePlayerName } from '../utils/playerName'
import { orderCategories } from '../utils/statOrder'
import type { TimePeriod, CustomDateRange } from '../types/api'
import { useMobileRedesign } from '../mobile/flag'
import { PositionFilter } from '../mobile/ui'
import PlayerRankingsMobile from '../mobile/pages/playerRankings/PlayerRankingsMobile'
import '../mobile/pages/playerRankings/playerRankings.css'
import {
  matchesFantasyTeam,
  parseFantasyTeamFilter,
  type FantasyTeamFilter,
} from '../mobile/pages/playerRankings/filters'
import {
  computePlayerRankings,
  effectiveRankingWeights,
  getRawValue,
  partitionByDataAvailability,
  DEFAULT_CATEGORIES,
  PERCENTAGE_CATEGORIES,
  CATEGORY_LABELS,
  type RankingCategory,
  type RankedPlayer,
  type RankingsConfig,
  matchesPositionFilter,
} from '../utils/playerRankings'

const DEFAULT_WEIGHTS = Object.fromEntries(DEFAULT_CATEGORIES.map(c => [c, 1])) as Record<RankingCategory, number>

const ALL_POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C']

/** The old desktop control stored one position. Keep it when the multi-select has never been saved. */
function savedPositions(): string[] | undefined {
  try {
    if (localStorage.getItem('fw:playerRankings.positions') !== null) return undefined
    const single = JSON.parse(localStorage.getItem('fw:playerRankings.position') ?? 'null')
    return typeof single === 'string' && ALL_POSITIONS.includes(single) ? [single] : undefined
  } catch {
    return undefined
  }
}

export default function PlayerRankings() {
  const [period, setPeriod] = useState<TimePeriod>('season')
  const [customRange, setCustomRange] = useState<CustomDateRange | null>(null)
  const { data: playersData, isLoading, error } = useGetAllPlayersQuery({
    limit: 1200,
    time_period: period,
    ...(period === 'custom' && customRange ? { start: customRange.start, end: customRange.end } : {}),
  })
  const { data: teams, isSuccess: teamsLoaded } = useGetTeamsListQuery()
  const teamsHaveAbbrevs = (teams ?? []).some(team => team.abbrev)
  // The teams list carries the short code once the API includes it. Until then,
  // the activity feed's team list has the same codes.
  const { data: latestMoves } = useGetLatestMovesQuery(1, { skip: !teamsLoaded || teamsHaveAbbrevs })
  const { myTeamId, isMyTeam } = useMyTeam()
  const abbrevById = useMemo(() => {
    const map = new Map<number, string>()
    for (const team of teams ?? []) {
      if (team.abbrev) map.set(team.team_id, team.abbrev)
    }
    if (map.size === 0) {
      for (const team of latestMoves?.teams ?? []) {
        if (team.abbrev) map.set(team.team_id, team.abbrev)
      }
    }
    return map
  }, [teams, latestMoves])
  const allPlayers = useMemo(() => playersData?.players ?? [], [playersData])
  const { available: players, excluded: excludedPlayers } = useMemo(
    () => partitionByDataAvailability(allPlayers),
    [allPlayers]
  )
  // This league's actual scoring categories, from the API response — falls
  // back to the historical default 8 until the first response lands. Shown
  // in the app-wide stat order.
  const apiCategories = playersData?.categories
  const categories = useMemo(
    () => orderCategories(apiCategories?.length ? apiCategories : DEFAULT_CATEGORIES),
    [apiCategories]
  )
  const reverseCategories = useMemo(
    () => new Set(playersData?.reverse_categories ?? []),
    [playersData?.reverse_categories]
  )

  const [calcMode, setCalcMode] = usePersistedState<'totals' | 'per_game'>('playerRankings.calcMode', 'per_game')
  const [displayMode, setDisplayMode] = usePersistedState<'totals' | 'per_game'>('playerRankings.displayMode', 'per_game')
  const [minGp, setMinGp] = usePersistedState('playerRankings.minGp', 0)
  const [minMin, setMinMin] = usePersistedState('playerRankings.minMin', 0)
  const [positionsSeed] = useState(savedPositions)
  const [positionsPicked, setPositionsPicked] = usePersistedState<string[]>('playerRankings.positions', [], positionsSeed)
  const [nbaTeamsRaw, setNbaTeams] = usePersistedState<string[]>('playerRankings.nbaTeams', [])
  const nbaTeams = useMemo(() => parseNbaTeams(nbaTeamsRaw), [nbaTeamsRaw])
  useEffect(() => {
    if (nbaTeams.length !== nbaTeamsRaw.length) setNbaTeams(nbaTeams)
  }, [nbaTeams, nbaTeamsRaw, setNbaTeams])
  const [fantasyTeamRaw, setFantasyTeam] = usePersistedState<FantasyTeamFilter>('playerRankings.fantasyTeam', null)
  const fantasyTeam = useMemo(() => parseFantasyTeamFilter(fantasyTeamRaw), [fantasyTeamRaw])
  useEffect(() => {
    if (JSON.stringify(fantasyTeamRaw) !== JSON.stringify(fantasyTeam)) setFantasyTeam(fantasyTeam)
  }, [fantasyTeam, fantasyTeamRaw, setFantasyTeam])
  const [weights, setWeights] = usePersistedState<Record<RankingCategory, number>>('playerRankings.weights', { ...DEFAULT_WEIGHTS })
  // A persisted weights object from a previous session (or the default 8)
  // may be missing an entry for a category this league scores (e.g. TO) —
  // default any missing category to weight 1 rather than treating it as punted.
  const effectiveWeights = useMemo(
    () => effectiveRankingWeights(categories, weights),
    [weights, categories],
  )
  const [displayLimit, setDisplayLimit] = useState<number | null>(null)
  const [hiddenColumns, setHiddenColumns] = usePersistedState<string[]>('playerRankings.hiddenColumns', [])
  const hiddenColumnSet = useMemo(() => new Set(hiddenColumns), [hiddenColumns])
  const columnShown = (id: string) => !hiddenColumnSet.has(id)
  const toggleColumn = (id: string) => {
    setHiddenColumns(current => current.includes(id) ? current.filter(column => column !== id) : [...current, id])
  }
  const setColumnGroupHidden = (ids: string[], hide: boolean) => {
    setHiddenColumns(current => setColumnsHidden(current, ids, hide))
  }
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const resultsRef = useRef<HTMLDivElement>(null)
  const searchQuery = useMemo(() => normalizePlayerName(deferredSearch), [deferredSearch])
  const [sliderResetKey, setSliderResetKey] = useState(0)
  const [sortCol, setSortCol] = useState<SortCol>('totalZ')
  const [sortAsc, setSortAsc] = useState(false)
  const [rankedPlayers, setRankedPlayers] = useState<RankedPlayer[]>([])
  const [baselineRanks, setBaselineRanks] = useState<Map<string, { rank: number; totalZ: number }> | null>(null)
  const weightsChanged = useMemo(
    () => categories.some(cat => effectiveWeights[cat] !== 1),
    [categories, effectiveWeights],
  )
  const showGain = weightsChanged && baselineRanks != null
  const [hasCalculated, setHasCalculated] = useState(false)
  const [, startTransition] = useTransition()
  const mobile = useMobileRedesign()

  useEffect(() => {
    if (period !== 'custom' || !customRange || excludedPlayers.length === 0) return
    console.warn(
      `${excludedPlayers.length} players excluded (no data for ${customRange.start}–${customRange.end}):`,
      excludedPlayers.map(p => p.player_name)
    )
  }, [period, customRange, excludedPlayers])

  const commitWeights = (next: Record<RankingCategory, number>) => {
    setWeights(next)
    // Gain columns disappear once every weight is 1. Drop a sort that was
    // pointing at them in the same update, instead of from an effect.
    const nextWeights = effectiveRankingWeights(categories, next)
    const stillWeighted = categories.some(cat => nextWeights[cat] !== 1)
    if (!stillWeighted && (sortCol === 'gain' || sortCol === 'gainZ')) {
      setSortCol('totalZ')
      setSortAsc(false)
    }
  }

  const handleReset = () => {
    setCalcMode('per_game')
    setDisplayMode('per_game')
    setPeriod('season')
    setCustomRange(null)
    setMinGp(0)
    setMinMin(0)
    setPositionsPicked([])
    setNbaTeams([])
    setFantasyTeam(null)
    commitWeights({ ...DEFAULT_WEIGHTS })
    setDisplayLimit(null)
    setHiddenColumns([])
    setSliderResetKey(k => k + 1)
  }

  const isPunted = (cat: RankingCategory) => effectiveWeights[cat] === 0

  const recompute = () => {
    const config: RankingsConfig = { calcMode, minGp, minMin, position: null, positions: [], weights: effectiveWeights }
    const next = computePlayerRankings(players, config, categories, reverseCategories)
    let baseline: Map<string, { rank: number; totalZ: number }> | null = null
    if (categories.some(cat => effectiveWeights[cat] !== 1)) {
      const equal = Object.fromEntries(categories.map(cat => [cat, 1])) as Record<RankingCategory, number>
      const base = computePlayerRankings(
        players,
        { ...config, weights: equal },
        categories,
        reverseCategories,
      )
      baseline = new Map(base.map((row, index) => [playerRankKey(row.player), { rank: index + 1, totalZ: row.totalZ }]))
    }
    // Low-priority: if another slider tick (or anything urgent) comes in
    // while this 500-row re-render is in flight, React interrupts/discards
    // it instead of finishing it first — keeps the slider itself responsive.
    startTransition(() => {
      setRankedPlayers(next)
      setBaselineRanks(baseline)
      setHasCalculated(true)
    })
  }

  const handleCalculate = () => {
    recompute()
    setSortCol('totalZ')
    setSortAsc(false)
  }

  useEffect(() => {
    if (players.length > 0) {
      // Ranks the newly loaded players (the heavy part runs in a transition).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      handleCalculate()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [players])

  // Live recompute as sliders/calc-mode change — no Calculate click needed.
  // `weights` only updates here once WeightSliders has already debounced a
  // drag internally, so this fires once per settled change, not per tick —
  // the 500-row table only re-renders once the slider actually stops moving.
  // Doesn't reset sortCol/sortAsc so an active sort survives a slider drag.
  useEffect(() => {
    if (players.length > 0 && hasCalculated) recompute()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weights, calcMode])

  const sortedPlayers = useMemo(() => {
    if (!rankedPlayers.length) return []
    const poolForRank = rankedPlayers.filter(r =>
      r.player.stats.gp >= minGp &&
      (r.player.stats.gp > 0 ? r.player.stats.minutes / r.player.stats.gp : 0) >= minMin
    )
    // rankedPlayers is already sorted by totalZ descending, so this keeps
    // "top N by rank" regardless of which column is currently sorted below.
    // The row number is the totalZ rank, so it stays with the player whichever
    // column the table is sorted by. It's taken before position, fantasy-team,
    // and NBA-team filters so a filtered player keeps his rank among the whole pool.
    // Search also runs after ranking, so a match keeps its overall rank, and it
    // ignores the Top-N limit — searching should find anyone in the pool.
    const withRank = poolForRank
      .map((ranked, idx) => {
        const rank = idx + 1
        const base = baselineRanks?.get(playerRankKey(ranked.player))
        const gain = base == null ? null : base.rank - rank
        const gainZ = base == null ? null : ranked.totalZ - base.totalZ
        return { ranked, rank, gain, gainZ }
      })
      .filter(r => matchesPositionFilter(r.ranked.player.positions, null, positionsPicked))
      .filter(r => matchesFantasyTeam(r.ranked.player.team_id, fantasyTeam))
      .filter(r => matchesNbaTeam(r.ranked.player.pro_team, nbaTeams))
      .filter(r => !searchQuery || normalizePlayerName(r.ranked.player.player_name).includes(searchQuery))
    const limited = displayLimit === null || searchQuery ? withRank : withRank.slice(0, displayLimit)
    return limited.sort((a, b) => {
      if (sortCol === 'rank') return sortAsc ? a.rank - b.rank : b.rank - a.rank
      if (sortCol === 'gain' || sortCol === 'gainZ') {
        const aVal = sortCol === 'gain' ? a.gain : a.gainZ
        const bVal = sortCol === 'gain' ? b.gain : b.gainZ
        if (aVal == null && bVal == null) return 0
        if (aVal == null) return 1
        if (bVal == null) return -1
        return sortAsc ? aVal - bVal : bVal - aVal
      }
      const aVal = getSortVal(a.ranked, sortCol, displayMode)
      const bVal = getSortVal(b.ranked, sortCol, displayMode)
      return sortAsc ? aVal - bVal : bVal - aVal
    })
  }, [rankedPlayers, baselineRanks, sortCol, sortAsc, minGp, minMin, positionsPicked, fantasyTeam, nbaTeams, displayMode, displayLimit, searchQuery])

  const handleSort = (col: SortCol) => {
    if (col === sortCol) setSortAsc(a => !a)
    // Rank 1 is best, so rank starts ascending; every other column starts high-to-low.
    else { setSortCol(col); setSortAsc(col === 'rank') }
  }

  const fmt = (n: number, decimals = 2) => n.toFixed(decimals)
  const fmtPct = (n: number) => (n * 100).toFixed(1) + '%'

  const minutesLabel = displayMode === 'totals' ? 'MIN' : 'MPG'
  const columnGroups = useMemo(() => rankingColumnGroups({
    categories,
    label: cat => CATEGORY_LABELS[cat] ?? cat,
    minutesLabel,
    showGain,
  }), [categories, minutesLabel, showGain])

  const rawDisplay = (ranked: RankedPlayer, cat: RankingCategory) => {
    const val = getRawValue(ranked.player, cat, displayMode)
    return PERCENTAGE_CATEGORIES.has(cat) ? fmtPct(val) : fmt(val, 1)
  }

  if (isLoading) return <LoadingSpinner />
  if (error) return <ErrorMessage message={getErrorMessage(error, 'Failed to load players.')} />

  if (mobile) {
    return (
      <PlayerRankingsMobile
        search={search}
        onSearchChange={setSearch}
        searchActive={!!searchQuery}
        hasCalculated={hasCalculated}
        rows={sortedPlayers}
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
        weights={effectiveWeights}
        onWeights={commitWeights}
        sliderResetKey={sliderResetKey}
        playersLoaded={players.length}
        onReset={handleReset}
        isPunted={isPunted}
        fantasyAbbrev={teamId => fantasyTeamAbbrev(teamId, abbrevById)}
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
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4">
      <div className="max-w-screen-2xl mx-auto">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-4 sm:mb-6">Player Rankings</h1>

        <section className="pr-filters mr-root" aria-label="Player ranking filters">
          <div className="pr-rank">
            <ModeControl label="Calc mode" tone="mr-pr-calc" value={calcMode} onChange={setCalcMode} />
            <ModeControl label="Display mode" tone="mr-pr-disp" value={displayMode} onChange={setDisplayMode} />
            <button type="button" className="pr-reset" onClick={handleReset}>Reset</button>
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

          <div className="pr-weights">
            <WeightSliders key={sliderResetKey} categories={categories} initialWeights={effectiveWeights} onCommit={commitWeights} />
          </div>
          <div className="pr-top-search">
            <PlayerSearchBox value={search} onChange={setSearch} className="pr-search" />
            {searchQuery && hasCalculated && (
              <p className="pr-search-note" aria-live="polite">
                {sortedPlayers.length === 0
                  ? 'No players match'
                  : `${sortedPlayers.length} ${sortedPlayers.length === 1 ? 'player' : 'players'} found · ranks are overall`}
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

        {!hasCalculated && (
          <div className="text-center text-gray-400 dark:text-gray-500 py-16">
            Set your weights and press Calculate to rank players.
          </div>
        )}

        {hasCalculated && sortedPlayers.length === 0 && (
          <div className="text-center text-gray-400 dark:text-gray-500 py-16">
            {searchQuery ? (
              <>
                No players match “{search.trim()}” with the current filters.{' '}
                <button onClick={() => setSearch('')} className="text-blue-600 dark:text-blue-400 hover:underline">Clear search</button>
              </>
            ) : 'No players match the current filters.'}
          </div>
        )}

        {hasCalculated && sortedPlayers.length > 0 && (
          <div ref={resultsRef}>
            <RankingsTable
              rows={sortedPlayers}
              categories={categories}
              sortCol={sortCol}
              sortAsc={sortAsc}
              onSort={handleSort}
              showGain={showGain}
              displayMode={displayMode}
              isPunted={isPunted}
              columnShown={columnShown}
              fantasyAbbrev={teamId => fantasyTeamAbbrev(teamId, abbrevById)}
              isMyTeam={isMyTeam}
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

function PlayerSearchBox({ value, onChange, className = '' }: { value: string; onChange: (value: string) => void; className?: string }) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <div className={`relative w-full sm:max-w-md ${className}`.trim()}>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="currentColor"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400"
      >
        <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 1 0 3.4 9.83l3.64 3.63a.75.75 0 1 0 1.06-1.06l-3.63-3.64A5.5 5.5 0 0 0 9 3.5ZM5 9a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z" clipRule="evenodd" />
      </svg>
      <input
        ref={inputRef}
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        aria-label="Search players"
        placeholder="Search players…"
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') onChange('') }}
        className="w-full pl-9 pr-9 py-2.5 sm:py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-base sm:text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => { onChange(''); inputRef.current?.focus() }}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-gray-200 dark:hover:bg-gray-700"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
            <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
          </svg>
        </button>
      )}
    </div>
  )
}
