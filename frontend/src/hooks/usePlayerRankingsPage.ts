import { useState, useMemo, useRef, useEffect, useDeferredValue } from 'react'
import { usePersistedState } from './usePersistedState'
import { useGetAllPlayersQuery, useGetLatestMovesQuery, useGetTeamsListQuery } from '../store/api/fantasyApi'
import {
playerRankKey,
sortRankedRows,
type SortCol
} from '../components/playerRankings/rankingsTableShared'
import { rankingRows, sameLockedPlayer, type LockedPlayer } from '../components/playerRankings/rankingLocks'
import { useMyTeam } from '../context/MyTeamContext'
import { rankingColumnGroups, setColumnsHidden } from '../components/playerRankings/rankingColumns'
import { matchesNbaTeam, parseNbaTeams } from '../components/playerRankings/nbaTeams'
import { normalizePlayerName } from '../utils/playerName'
import { orderCategories } from '../utils/statOrder'
import type { TimePeriod, CustomDateRange } from '../types/api'
import { useMobileRedesign } from '../mobile/flag'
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

export const ALL_POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C']

const DEFAULT_WEIGHTS = Object.fromEntries(DEFAULT_CATEGORIES.map(c => [c, 1])) as Record<RankingCategory, number>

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

/** State of the Player Rankings page: weights, locks, filters and the ranked rows. */
export function usePlayerRankingsPage() {
  const [period, setPeriod] = useState<TimePeriod>('season')
  const [customRange, setCustomRange] = useState<CustomDateRange | null>(null)
  const { currentData: playersData, isLoading, isFetching, error } = useGetAllPlayersQuery({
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
  const [lockedPlayers, setLockedPlayers] = usePersistedState<LockedPlayer[]>('playerRankings.lockedPlayers', [])
  const [locksEnabled, setLocksEnabled] = usePersistedState('playerRankings.locksEnabled', false)
  const [alwaysShowLocks, setAlwaysShowLocks] = usePersistedState('playerRankings.alwaysShowLocks', true)
  const [lockedOnly, setLockedOnly] = useState(false)
  const toggleLock = (player: LockedPlayer) => {
    if (lockedOnly && lockedPlayers.every(lock => sameLockedPlayer(lock, player))) setLockedOnly(false)
    setLockedPlayers(current => current.some(lock => sameLockedPlayer(lock, player))
      ? current.filter(lock => !sameLockedPlayer(lock, player))
      : [...current, { player_id: player.player_id, player_name: player.player_name }])
  }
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
  const hasEnabledLocks = locksEnabled && lockedPlayers.length > 0
  const hasCalculated = !!playersData || hasEnabledLocks
  const pendingPeriod = isFetching && !playersData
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
    setLockedOnly(false)
    setHiddenColumns([])
    setSortCol('totalZ')
    setSortAsc(false)
    setSliderResetKey(k => k + 1)
  }

  const isPunted = (cat: RankingCategory) => effectiveWeights[cat] === 0

  const rankingWeights = useDeferredValue(effectiveWeights)
  const config = useMemo<RankingsConfig>(
    () => ({ calcMode, minGp, minMin, position: null, weights: rankingWeights }),
    [calcMode, minGp, minMin, rankingWeights],
  )
  const rankedPlayers = useMemo(
    () => computePlayerRankings(players, config, categories, reverseCategories),
    [players, config, categories, reverseCategories],
  )
  const baselineRanks = useMemo(() => {
    if (categories.some(cat => rankingWeights[cat] !== 1)) {
      const equal = Object.fromEntries(categories.map(cat => [cat, 1])) as Record<RankingCategory, number>
      const base = computePlayerRankings(
        players,
        { ...config, weights: equal },
        categories,
        reverseCategories,
      )
      return new Map(base.map((row, index) => [playerRankKey(row.player), { rank: index + 1, totalZ: row.totalZ }]))
    }
    return null
  }, [players, config, categories, reverseCategories, rankingWeights])
  const showGain = baselineRanks != null
  const { rows, matchCount, extraCount } = useMemo(() => rankingRows({
    players: allPlayers,
    ranked: rankedPlayers,
    baseline: baselineRanks,
    locks: locksEnabled ? lockedPlayers : [],
    includeOutsideFilters: alwaysShowLocks || lockedOnly,
    matches: player => matchesPositionFilter(player.positions, null, positionsPicked)
      && matchesFantasyTeam(player.team_id, fantasyTeam)
      && matchesNbaTeam(player.pro_team, nbaTeams)
      && (!searchQuery || normalizePlayerName(player.player_name).includes(searchQuery)),
    // Search still ignores Top N so an ordinary match keeps its overall rank.
    limit: searchQuery ? null : displayLimit,
    config, categories, reverseCategories,
  }), [allPlayers, rankedPlayers, baselineRanks, locksEnabled, lockedPlayers, alwaysShowLocks, lockedOnly, positionsPicked, fantasyTeam, nbaTeams, searchQuery, displayLimit, config, categories, reverseCategories])
  const sortedPlayers = useMemo(
    () => sortRankedRows(lockedOnly ? rows.filter(row => row.locked) : rows, sortCol, sortAsc, displayMode),
    [rows, lockedOnly, sortCol, sortAsc, displayMode],
  )
  const searchSummary = matchCount === 0
    ? 'No players match'
    : `${matchCount} ${matchCount === 1 ? 'player' : 'players'} found · ranks are overall`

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
    includeLocks: locksEnabled,
  }), [categories, minutesLabel, showGain, locksEnabled])

  const rawDisplay = (ranked: RankedPlayer, cat: RankingCategory) => {
    const val = getRawValue(ranked.player, cat, displayMode)
    return PERCENTAGE_CATEGORIES.has(cat) ? fmtPct(val) : fmt(val, 1)
  }

  return {
    period, setPeriod, customRange, setCustomRange, playersData, isLoading, error, teams, myTeamId, isMyTeam,
    abbrevById, players, categories, calcMode, setCalcMode, displayMode, setDisplayMode, minGp, setMinGp, minMin,
    setMinMin, positionsPicked, setPositionsPicked, setNbaTeams, nbaTeams, setFantasyTeam, fantasyTeam,
    effectiveWeights, displayLimit, setDisplayLimit, lockedPlayers, setLockedPlayers, locksEnabled, setLocksEnabled,
    alwaysShowLocks, setAlwaysShowLocks, lockedOnly, setLockedOnly, toggleLock, setHiddenColumns, hiddenColumnSet,
    columnShown, toggleColumn, setColumnGroupHidden, search, setSearch, resultsRef, searchQuery, sliderResetKey,
    sortCol, setSortCol, sortAsc, setSortAsc, hasEnabledLocks, hasCalculated, pendingPeriod, mobile, commitWeights,
    handleReset, isPunted, showGain, extraCount, sortedPlayers, searchSummary, handleSort, fmt, columnGroups,
    rawDisplay,
  }
}
