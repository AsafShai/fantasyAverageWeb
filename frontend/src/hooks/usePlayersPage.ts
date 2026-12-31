import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router'
import type { PlayerTableMode } from '../components/PlayerWeekColumns'
import type { ScheduleHorizon } from '../components/scheduleHorizons'
import { FF_PAST_SLATES } from '../config/featureFlags'
import {
  useGetAllPlayersQuery,
  useGetCurrentSlateDateQuery,
  useGetMatchupDatesQuery,
  useGetMatchupsTodayQuery,
  useGetScheduleQuery,
  useGetTeamsListQuery,
  useGetUpcomingDatesQuery,
} from '../store/api/fantasyApi'
import type { CustomDateRange, PlayerFilters, PlayerMatchup, TimePeriod } from '../types/api'
import { filterPlayers, PLAYERS_URL_SCHEMA } from '../utils/playerList'
import { useDebounce } from './useDebounce'
import { useInjuryBadges } from './useInjuryBadges'
import { usePersistedState } from './usePersistedState'
import { useUrlState } from './useUrlState'

/** State, URL and data of the Players page, for the desktop and the phone layout. */
export function usePlayersPage() {
  // Re-applied after every navigation: closing the phone Filters sheet steps
  // back over its history entry, which still has the pre-filter query.
  const { key: locationKey } = useLocation()
  const [urlState, setUrlState, urlKeys] = useUrlState(PLAYERS_URL_SCHEMA)
  const [filters, setFilters] = useState<PlayerFilters>(() => ({
    search: urlState.q,
    positions: urlState.pos,
    status: urlState.status,
    team_id: urlState.team === '' ? null : Number(urlState.team),
    stat_filters: urlState.sf,
  }))
  const [showAverages, setShowAverages] = usePersistedState(
    'players.showAverages',
    true,
    urlKeys.has('avg') ? urlState.avg : undefined,
  )
  const [customRange, setCustomRange] = useState<CustomDateRange | null>(() =>
    urlState.from && urlState.to ? { start: urlState.from, end: urlState.to } : null
  )
  // A link to picked dates that names none opens the season: the server refuses a custom period without dates.
  const [timePeriod, setTimePeriod] = useState<TimePeriod>(urlState.period === 'custom' && !customRange ? 'season' : urlState.period)
  const [integerMode, setIntegerMode] = usePersistedState('players.integerMode', true)
  const [tableMode, setTableMode] = useState<PlayerTableMode>('stats')
  const [scheduleHorizon, setScheduleHorizon] = useState<ScheduleHorizon>(7)

  const { data, isLoading, error } = useGetAllPlayersQuery({
    page: 1,
    limit: 1200,
    time_period: timePeriod,
    ...(timePeriod === 'custom' && customRange ? { start: customRange.start, end: customRange.end } : {}),
  })
  const { data: teams } = useGetTeamsListQuery()
  const { data: schedule } = useGetScheduleQuery()

  useEffect(() => {
    if (timePeriod !== 'custom' || !customRange || !data?.players) return
    const excluded = data.players.filter(p => p.has_data === false)
    if (excluded.length > 0) {
      console.warn(
        `${excluded.length} players excluded (no data for ${customRange.start}–${customRange.end}):`,
        excluded.map(p => p.player_name)
      )
    }
  }, [timePeriod, customRange, data])

  // Slate picker: next game days for everyone; past dates (what-if/debug view
  // — that day's games with current player state) are flag-gated.
  const [slateDate, setSlateDate] = useState(urlState.slate)
  const { data: upcomingDates = [] } = useGetUpcomingDatesQuery()
  const { data: pastDates = [] } = useGetMatchupDatesQuery(undefined, { skip: !FF_PAST_SLATES })
  const { data: currentSlateDate } = useGetCurrentSlateDateQuery()
  const selectedSlateDate = slateDate || currentSlateDate || ''
  const playingTeamsOnSlate = useMemo(() => {
    if (!selectedSlateDate || !schedule) return null
    return new Set(
      schedule.teams
        .filter(team => team.games.some(game => game.date === selectedSlateDate))
        .map(team => team.abbreviation)
    )
  }, [schedule, selectedSlateDate])
  const [playingOnSlateOnly, setPlayingOnSlateOnly] = useState(urlState.onslate)
  const { data: matchups = [] } = useGetMatchupsTodayQuery(
    slateDate ? slateDate.replaceAll('-', '') : undefined,
  )
  const matchupMap = useMemo(
    () => new Map(matchups.map((m: PlayerMatchup) => [m.player_name, m])),
    [matchups]
  )
  // Badges for the picked slate (today when none is picked): NBA report when
  // the player's team has submitted it for that day, else ESPN's status.
  const injuryBadges = useInjuryBadges(slateDate || null)

  const teamMap = useMemo(() => {
    if (!teams) return new Map<number, string>()
    return new Map(teams.map(team => [team.team_id, team.team_name]))
  }, [teams])

  const debouncedSearch = useDebounce(filters.search, 250)

  const isCustom = timePeriod === 'custom' && customRange !== null
  useEffect(() => {
    setUrlState({
      q: debouncedSearch ?? '',
      pos: filters.positions ?? [],
      status: filters.status ?? [],
      team: filters.team_id === null || filters.team_id === undefined ? '' : String(filters.team_id),
      sf: filters.stat_filters ?? [],
      period: timePeriod,
      from: isCustom ? customRange.start : '',
      to: isCustom ? customRange.end : '',
      slate: slateDate,
      onslate: playingOnSlateOnly,
      avg: showAverages,
    })
  }, [
    setUrlState,
    debouncedSearch,
    filters.positions,
    filters.status,
    filters.team_id,
    filters.stat_filters,
    timePeriod,
    isCustom,
    customRange,
    slateDate,
    playingOnSlateOnly,
    showAverages,
    locationKey,
  ])

  const players = useMemo(
    () => filterPlayers(data?.players ?? [], filters, debouncedSearch, showAverages, playingOnSlateOnly ? playingTeamsOnSlate : 'any'),
    [data, filters, showAverages, debouncedSearch, playingOnSlateOnly, playingTeamsOnSlate],
  )

  return {
    isLoading,
    error,
    players,
    actualStart: data?.actual_start,
    actualEnd: data?.actual_end,
    filters,
    setFilters,
    teams,
    teamMap,
    showAverages,
    setShowAverages,
    timePeriod,
    setTimePeriod,
    customRange,
    setCustomRange,
    integerMode,
    setIntegerMode,
    tableMode,
    setTableMode,
    scheduleHorizon,
    setScheduleHorizon,
    slateDate,
    setSlateDate,
    upcomingDates,
    pastDates,
    currentSlateDate,
    selectedSlateDate,
    slateUsable: !!selectedSlateDate && !!playingTeamsOnSlate,
    playingOnSlateOnly,
    setPlayingOnSlateOnly,
    matchupMap,
    injuryBadges,
    schedule,
  }
}

export type PlayersPage = ReturnType<typeof usePlayersPage>
