import { useFollowedWeights } from './useCategoryWeights'
import { useParams } from 'react-router'
import { rosterColumns, rosterStatColumns, rosterTotals, rosterUsage, sortRoster } from '../utils/teamRoster'
import { useState, useMemo, useEffect } from 'react'
import { usePersistedState } from '../hooks/usePersistedState'
import { useUrlState, enumParam, isoDateParam, stringParam } from '../hooks/useUrlState'
import { useGetAllPlayersQuery, useGetTeamDetailQuery, useGetLeagueSummaryQuery, useGetMatchupsTodayQuery, useGetScheduleQuery, useGetTeamRosterDayQuery } from '../store/api/fantasyApi'
import type { TimePeriod, PlayerMatchup, CustomDateRange, Player } from '../types/api'
import { useLiveQuery } from '../hooks/useLiveQuery'
import { liveSectionNote, slotTonightNote, startersNote, tonightGp, tonightPoints } from '../utils/live'
import type { PaceContext } from '../utils/slotProjection'
import { useInjuryBadges } from '../hooks/useInjuryBadges'
import { orderCategories } from '../utils/statOrder'
import { type PlayerTableMode } from '../components/PlayerWeekColumns'
import { type ScheduleHorizon } from '../components/scheduleHorizons'
import { lineupSlotOrder, rosterDayCanFilterPlayed, rosterDayNote } from '../utils/rosterDay'
import { easternToday, formatSlateDate, opponentsByTeamDate, weekOpponent, weekScheduleDays } from '../utils/slateWindow'
import { useIsDarkTheme } from '../hooks/useIsDarkTheme'
import { TEAM_TABS, type TeamTab } from '../mobile/team/types'
import { DEFAULT_CATEGORIES, seasonReferencePool } from '../utils/playerRankings'
import type { ZScoreSource } from '../components/boxScores/ZScoreBreakdown'
import {
buildTeamRosterStatMeta,
playerUsgPct,
rosterStatHeatEligible,
rosterStatHeatStyle,
type RosterStatColumnKey,
} from '../utils/teamRosterStatMeta'
import '../mobile/team/team.css'

// FG%/FT% are shown in the Shot Chart Stats block instead (fixed shooting
// stats, unrelated to the league's configured scoring categories).
const PERCENTAGE_CATEGORIES = new Set(['FG%', 'FT%'])

export const CATEGORY_DISPLAY_NAMES: Record<string, string> = {
  PTS: 'Points',
  REB: 'Rebounds',
  AST: 'Assists',
  STL: 'Steals',
  BLK: 'Blocks',
  '3PM': '3-Pointers',
  TO: 'Turnovers',
}

const TIME_PERIODS: readonly TimePeriod[] = ['season', 'last_7', 'last_15', 'last_30', 'custom']

const TEAM_DETAIL_URL_SCHEMA = {
  period: enumParam<TimePeriod>(TIME_PERIODS, 'season'),
  from: isoDateParam(),
  to: isoDateParam(),
  // Default to ESPN lineup order (PG, SG, SF, PF, C, G, F, UTIL, BE, IR).
  sort: stringParam('lineup_slot'),
  order: enumParam(['asc', 'desc'] as const, 'asc'),
  // Roster table mode; Daily (roster by day) is the default.
  mode: enumParam<PlayerTableMode>(['daily', 'stats', 'schedule'], 'daily'),
  // Daily mode's day; empty = today.
  day: isoDateParam(),
  // Phone layout's tab (mobile redesign); desktop shows every section at once.
  tab: enumParam<TeamTab>(TEAM_TABS, 'roster'),
}

/** State, address, data and roster rows of the Team page, for the desktop and the phone layout. */
export function useTeamDetailPage(mobileRedesign: boolean) {
  const { teamId } = useParams<{ teamId: string }>()
  const teamIdNumber = teamId ? parseInt(teamId, 10) : 0
  const isDarkTheme = useIsDarkTheme()
  const [urlState, setUrlState] = useUrlState(TEAM_DETAIL_URL_SCHEMA)
  const [timePeriod, setTimePeriod] = useState<TimePeriod>(urlState.period)
  const [customRange, setCustomRange] = useState<CustomDateRange | null>(() =>
    urlState.from && urlState.to ? { start: urlState.from, end: urlState.to } : null
  )
  const { data: team_detail, error, isLoading } = useLiveQuery(useGetTeamDetailQuery, {
    teamId: teamIdNumber,
    time_period: timePeriod,
    ...(timePeriod === 'custom' && customRange ? { start: customRange.start, end: customRange.end } : {}),
  }, { refetchOnFocus: true, refetchOnReconnect: true })
  const { data: leagueSummary } = useGetLeagueSummaryQuery()
  const slotPace = useMemo((): PaceContext | undefined => {
    if (leagueSummary == null) return undefined
    return {
      avgPace: leagueSummary.nba_avg_pace,
      gameDaysLeft: leagueSummary.nba_game_days_left,
      gameDaysElapsed: leagueSummary.nba_game_days_elapsed,
    }
  }, [leagueSummary])

  useEffect(() => {
    if (timePeriod !== 'custom' || !customRange || !team_detail?.players) return
    const excluded = team_detail.players.filter(p => p.has_data === false)
    if (excluded.length > 0) {
      console.warn(
        `${excluded.length} players excluded (no data for ${customRange.start}–${customRange.end}):`,
        excluded.map(p => p.player_name)
      )
    }
  }, [timePeriod, customRange, team_detail])
  const [sortBy, setSortBy] = useState<string | null>(urlState.sort || null)
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(urlState.order)
  const [tableMode, setTableMode] = useState<PlayerTableMode>(urlState.mode)
  // '' = today (kept out of the URL so a shared link always opens on the current day).
  const [rosterDate, setRosterDate] = useState<string>(urlState.day)
  const [mobileTab, setMobileTab] = useState<TeamTab>(urlState.tab)

  const isCustom = timePeriod === 'custom' && customRange !== null
  useEffect(() => {
    setUrlState({
      period: timePeriod,
      from: isCustom ? customRange.start : '',
      to: isCustom ? customRange.end : '',
      sort: sortBy ?? '',
      order: sortOrder,
      mode: tableMode,
      day: tableMode === 'daily' ? rosterDate : '',
      tab: mobileRedesign ? mobileTab : 'roster',
    })
  }, [setUrlState, timePeriod, isCustom, customRange, sortBy, sortOrder, tableMode, rosterDate, mobileRedesign, mobileTab])
  const [showAverages, setShowAverages] = usePersistedState('teamDetail.showAverages', true)
  const [statHeatmap, setStatHeatmap] = usePersistedState('teamDetail.statHeatmap', false)
  const { data: leaguePlayersData } = useGetAllPlayersQuery(
    {
      page: 1,
      limit: 1200,
      time_period: timePeriod,
      ...(timePeriod === 'custom' && customRange ? { start: customRange.start, end: customRange.end } : {}),
    },
    { skip: tableMode !== 'stats' },
  )
  const rosterCategories = useMemo(
    () => orderCategories(leaguePlayersData?.categories?.length ? leaguePlayersData.categories : DEFAULT_CATEGORIES),
    [leaguePlayersData?.categories],
  )
  const rosterReverseCategories = useMemo(
    () => new Set(leaguePlayersData?.reverse_categories ?? []),
    [leaguePlayersData?.reverse_categories],
  )
  const weights = useFollowedWeights()
  const rosterStatMeta = useMemo(
    () => buildTeamRosterStatMeta(
      leaguePlayersData?.players ?? [],
      rosterCategories,
      rosterReverseCategories,
      showAverages ? 'per_game' : 'totals',
      weights,
    ),
    [leaguePlayersData?.players, rosterCategories, rosterReverseCategories, showAverages, weights],
  )
  const usgFromLeague = useMemo(() => {
    const map = new Map<number, number>()
    for (const p of leaguePlayersData?.players ?? []) {
      const usg = playerUsgPct(p)
      if (p.player_id != null && usg != null) map.set(p.player_id, usg)
    }
    return map
  }, [leaguePlayersData?.players])
  const [rosterDayOnlyPlayed, setRosterDayOnlyPlayed] = usePersistedState('teamDetail.rosterDayOnlyPlayed', false)
  const [scheduleHorizon, setScheduleHorizon] = useState<ScheduleHorizon>(7)
  const [coverageDate, setCoverageDate] = useState<string | null>(null)
  /** Which day is "in focus" in Schedule roster mode (who plays / column emphasis). */
  const [scheduleFocusDate, setScheduleFocusDate] = useState<string | null>(null)
  const showSchedule = tableMode === 'schedule'
  const showDaily = tableMode === 'daily'
  const showStats = tableMode === 'stats'
  const today = easternToday()
  // A past night never changes, so coming back to the tab does not ask for it again.
  const rosterDayCanChange = !rosterDate || rosterDate >= today
  const {
    currentData: rosterDay,
    isFetching: rosterDayFetching,
    error: rosterDayError,
  } = useLiveQuery(
    useGetTeamRosterDayQuery,
    { teamId: teamIdNumber, ...(rosterDate ? { date: rosterDate } : {}) },
    { skip: !showDaily || !teamIdNumber, refetchOnFocus: rosterDayCanChange, refetchOnReconnect: rosterDayCanChange },
  )
  // Shared with Box Scores: hides results, scores and live lines in Daily.
  const [spoilerSetting, setNoSpoilers] = usePersistedState('boxScores.noSpoilers', false)
  // No spoilers only matters for today: a past day is already over, so it always shows results.
  const rosterIsToday = rosterDay ? rosterDay.is_today : !rosterDate
  const noSpoilers = spoilerSetting && rosterIsToday
  const rosterPlayedFilter = Boolean(rosterDay && rosterDayCanFilterPlayed(rosterDay, noSpoilers))
  // Past-day Daily Z and heatmap use the season pool, like the box score and game log.
  const dailyPast = showDaily && !rosterIsToday
  const { data: dailySeasonData } = useGetAllPlayersQuery(
    { page: 1, limit: 1200, time_period: 'season' },
    { skip: !dailyPast },
  )
  const dailySeasonPlayers = dailySeasonData?.players
  const dailyZSource = useMemo<ZScoreSource | undefined>(() => {
    if (!dailyPast || !dailySeasonPlayers?.length) return undefined
    const categories = dailySeasonData?.categories?.length ? dailySeasonData.categories : DEFAULT_CATEGORIES
    const reverseCategories = dailySeasonData?.reverse_categories ?? []
    const pool = seasonReferencePool(dailySeasonPlayers, categories, new Set(reverseCategories))
    if (pool.length === 0) return undefined
    return { pool, categories, reverseCategories, weights }
  }, [dailyPast, dailySeasonPlayers, dailySeasonData?.categories, dailySeasonData?.reverse_categories, weights])
  const changeRosterDate = (date: string) => setRosterDate(date >= (rosterDay?.last_date ?? today) ? '' : date)
  const { data: schedule } = useGetScheduleQuery()
  const weekDays = useMemo(() => weekScheduleDays(easternToday(), scheduleHorizon), [scheduleHorizon])
  useEffect(() => {
    if (!showSchedule) return
    const dates = weekDays.map(d => d.date)
    if (dates.length === 0) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing; syncs state to a changed input, refactor separately
    setScheduleFocusDate(prev => {
      if (prev && dates.includes(prev)) return prev
      if (coverageDate && dates.includes(coverageDate)) return coverageDate
      return dates[0]
    })
  }, [showSchedule, scheduleHorizon, weekDays, coverageDate])
  const scheduleSpotlightDate = scheduleFocusDate ?? weekDays[0]?.date ?? null
  const opponents = useMemo(
    () => (schedule ? opponentsByTeamDate(schedule) : new Map<string, string>()),
    [schedule],
  )
  const [includedPlayers, setIncludedPlayers] = useState<Set<string> | null>(null)
  const coverageSlate = showStats && coverageDate ? coverageDate.replaceAll('-', '') : undefined
  const { data: liveMatchups = [] } = useGetMatchupsTodayQuery(undefined, { skip: !!coverageSlate })
  const { currentData: datedMatchups } = useGetMatchupsTodayQuery(coverageSlate, {
    skip: !coverageSlate,
  })
  const datedMatchupReady = datedMatchups !== undefined
  // Injury badges for the day the stats table shows (today when none is picked):
  // NBA report when the player's team has submitted it, else ESPN's status.
  const injuryBadges = useInjuryBadges(coverageSlate ? coverageDate : null)
  const matchupMap = useMemo(() => {
    const matchupRows = coverageSlate && datedMatchupReady ? datedMatchups ?? [] : liveMatchups
    return new Map(matchupRows.map((m: PlayerMatchup) => [m.player_name, m]))
  }, [coverageSlate, datedMatchupReady, datedMatchups, liveMatchups])
  // The route keeps this page mounted when it moves to another team (the header's
  // My team link, back/forward), so the roster selection resets with the team:
  // a set of the previous roster's names would leave every new player unchecked.
  const [rosterTeamId, setRosterTeamId] = useState(teamIdNumber)
  if (rosterTeamId !== teamIdNumber) {
    setRosterTeamId(teamIdNumber)
    setIncludedPlayers(null)
  }
  const handleSort = (column: string) => {
    if (sortBy === column) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')
    } else {
      setSortBy(column)
      setSortOrder('asc')
    }
  }

  const isPlayerIncluded = (playerName: string) =>
    includedPlayers === null || includedPlayers.has(playerName)

  const visiblePlayers = useMemo(
    () => team_detail?.players?.filter(p => p.has_data !== false) ?? [],
    [team_detail]
  )

  const playersForAverage = useMemo(
    () =>
      visiblePlayers.filter(
        p => (includedPlayers === null || includedPlayers.has(p.player_name)) && p.stats.gp > 0,
      ),
    [visiblePlayers, includedPlayers],
  )

  const scheduleSpotlightRows = useMemo(() => {
    const rosterPlayers = team_detail?.players ?? []
    if (!showSchedule || !scheduleSpotlightDate || rosterPlayers.length === 0) return []
    return [...rosterPlayers]
      .filter(p => !!weekOpponent(opponents, p.pro_team, scheduleSpotlightDate))
      .sort((a, b) => lineupSlotOrder(a.lineup_slot) - lineupSlotOrder(b.lineup_slot))
  }, [showSchedule, scheduleSpotlightDate, team_detail, opponents])

  const scheduleSummaryHeading = scheduleSpotlightDate
    ? `${formatSlateDate(scheduleSpotlightDate, { weekday: 'long', month: 'short', day: 'numeric' })}`
    : ''

  const togglePlayerInclusion = (playerName: string) => {
    setIncludedPlayers(prev => {
      const allNames = visiblePlayers.map(p => p.player_name)
      const currentIncluded = prev === null ? new Set(allNames) : new Set(prev)
      if (currentIncluded.has(playerName)) {
        currentIncluded.delete(playerName)
      } else {
        currentIncluded.add(playerName)
      }
      return currentIncluded.size === allNames.length ? null : currentIncluded
    })
  }

  const toggleAllPlayers = () => {
    if (!visiblePlayers.length) return
    const allIncluded = includedPlayers === null || includedPlayers.size === visiblePlayers.length
    setIncludedPlayers(allIncluded ? new Set() : null)
  }

  const formatNumber = (num: number) => num.toFixed(2)

  const rosterStatCellStyle = (player: Player, statKey: RosterStatColumnKey) => {
    if (!showStats || !statHeatmap || !rosterStatHeatEligible(statKey) || player.player_id == null) return undefined
    const z = rosterStatMeta.zByPlayerId.get(player.player_id)?.[statKey]
    return rosterStatHeatStyle(z, isDarkTheme)
  }

  const formatUsg = (player: Player) => {
    const usg = rosterUsage(player, usgFromLeague)
    return usg == null ? '—' : `${usg.toFixed(1)}%`
  }

  const formatStat = (value: number, gp: number, isPercentage: boolean = false) => {
    if (isPercentage) {
      return formatNumber(value * 100) + '%'
    }
    if (showAverages) {
      return gp > 0 ? formatNumber(value / gp) : '0.0'
    }
    return formatNumber(value)
  }

  const teamAverage = useMemo(() => rosterTotals(playersForAverage, showAverages), [playersForAverage, showAverages])

  // This league's actual scoring categories, in order, excluding percentages
  // (shown separately in Shot Chart Stats) — sourced from the API response
  // rather than a hardcoded list.
  const perGameCategories = orderCategories(Object.keys(team_detail?.category_ranks ?? {})
    .filter(key => !PERCENTAGE_CATEGORIES.has(key)))

  const statColumns = rosterStatColumns(showAverages)
  const columns = rosterColumns(showSchedule, statColumns, weekDays)
  const sortedPlayers = sortRoster(team_detail?.players ?? [], sortBy, sortOrder, {
    showAverages, opponents, weekDays, rankByPlayerId: rosterStatMeta.rankByPlayerId, leagueUsage: usgFromLeague,
  })

  /** ESPN lineup order (same as default URL schema). */
  const resetStatsSort = () => {
    setSortBy('lineup_slot')
    setSortOrder('asc')
  }

  const showStatsSortReset =
    showStats && !(sortBy === 'lineup_slot' && sortOrder === 'asc')

  const periodLabel = (() => {
    switch (timePeriod) {
      case 'last_7': return 'Last 7'
      case 'last_15': return 'Last 15'
      case 'last_30': return 'Last 30'
      case 'custom': return 'Custom'
      case 'season':
      default: return 'Season'
    }
  })()
  const statsLive = liveSectionNote(team_detail?.live, 'stats')
  const rosterSubtitle =
    tableMode === 'daily'
      ? rosterDay
        ? rosterDayNote(rosterDay, undefined, noSpoilers)
        : rosterDayFetching
          ? 'Loading day…'
          : 'Daily roster'
      : tableMode === 'stats'
        ? `${periodLabel} · ${showAverages ? 'Per game' : 'Totals'}`
        : `Next ${scheduleHorizon} days`

  const slotsLive = liveSectionNote(team_detail?.live, 'slots')
  const gpTonight = tonightGp(team_detail?.live, team_detail?.tonight)
  const pointsTonight = tonightPoints(team_detail?.live, team_detail?.tonight)
  const playingNote = startersNote(team_detail?.live, team_detail?.tonight)
  const slotTonight = (slot: string) => slotTonightNote(team_detail?.live, team_detail?.tonight, slot)
  const slotUsageBase =
    typeof leagueSummary?.nba_game_days_left === 'number'
      ? `${leagueSummary.nba_game_days_left} game days left${typeof leagueSummary?.nba_avg_pace === 'number' ? ` · NBA pace ${leagueSummary.nba_avg_pace.toFixed(1)}` : ''}`
      : undefined
  const slotUsageSubtitle = slotsLive ? [slotUsageBase, slotsLive].filter(Boolean).join(' · ') : slotUsageBase
  const teamCount = leagueSummary?.total_teams ?? Math.max(...Object.values(team_detail?.category_ranks ?? {}), 1)

  return {
    teamIdNumber,
    team_detail,
    error,
    isLoading,
    leagueSummary,
    slotPace,
    timePeriod,
    setTimePeriod,
    customRange,
    setCustomRange,
    sortBy,
    sortOrder,
    handleSort,
    tableMode,
    setTableMode,
    rosterDate,
    mobileTab,
    setMobileTab,
    showAverages,
    setShowAverages,
    statHeatmap,
    setStatHeatmap,
    rosterStatMeta,
    isDarkTheme,
    dailySeasonPlayers,
    dailyZSource,
    rosterDayOnlyPlayed,
    setRosterDayOnlyPlayed,
    scheduleHorizon,
    setScheduleHorizon,
    showSchedule,
    showDaily,
    showStats,
    today,
    rosterDay,
    rosterDayFetching,
    rosterDayError,
    setNoSpoilers,
    rosterIsToday,
    noSpoilers,
    rosterPlayedFilter,
    changeRosterDate,
    weekDays,
    scheduleSpotlightDate,
    setScheduleFocusDate,
    opponents,
    injuryBadges,
    matchupMap,
    isPlayerIncluded,
    visiblePlayers,
    playersForAverage,
    scheduleSpotlightRows,
    scheduleSummaryHeading,
    togglePlayerInclusion,
    toggleAllPlayers,
    rosterStatCellStyle,
    formatUsg,
    formatStat,
    formatNumber,
    teamAverage,
    perGameCategories,
    statColumns,
    columns,
    sortedPlayers,
    resetStatsSort,
    showStatsSortReset,
    statsLive,
    rosterSubtitle,
    gpTonight,
    pointsTonight,
    playingNote,
    slotTonight,
    slotUsageSubtitle,
    teamCount,
    periodLabel,
    allIncluded: includedPlayers === null || includedPlayers.size === visiblePlayers.length,
    includedCount: includedPlayers === null ? visiblePlayers.length : includedPlayers.size,
    /** A day was picked in Roster coverage: its matchups and injuries show, and the schedule jumps to it. */
    pickCoverageDate: (date: string | null) => {
      setCoverageDate(date)
      setScheduleFocusDate(date)
    },
    coverageDate: showSchedule ? scheduleSpotlightDate : coverageDate,
    matchupsPending: !!coverageSlate && !datedMatchupReady,
  }
}

export type TeamDetailPage = ReturnType<typeof useTeamDetailPage>
