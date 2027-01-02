import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { TEAM_TABS, type TeamTab } from '../mobile/team/types'
import {
  useGetLeagueSummaryQuery, useGetScheduleQuery, useGetTeamDetailQuery, useGetTeamRosterDayQuery, useGetTeamRosterNightsQuery,
} from '../store/api/fantasyApi'
import type { CustomDateRange, TimePeriod } from '../types/api'
import { slotTonightNote } from '../utils/live'
import { liveRosterMoment } from '../utils/rosterDay'
import { addDays, easternToday, teamOpeningNight } from '../utils/slateWindow'
import type { PaceContext } from '../utils/slotProjection'
import { orderCategories } from '../utils/statOrder'
import { boardSort, nextSort, type BoardView, type SortKey } from '../utils/teamBoard'
import { nbaGames, rosterNightCount, stripMonths, type NightCount } from '../utils/teamNights'
import { useLiveQuery } from './useLiveQuery'
import { usePersistedState } from './usePersistedState'
import { enumParam, isoDateParam, stringParam, useUrlState } from './useUrlState'

// FG%/FT% have their own lines in "Shooting and averages".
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

/** What the players table shows: one night, or a period's numbers. */
export type ViewId = 'night' | 'last_7' | 'last_15' | 'last_30' | 'season' | 'custom'

const NIGHTS_POLL_MS = 5_000

export const DAYS_AHEAD = [7, 14] as const
export type DaysAhead = (typeof DAYS_AHEAD)[number]

const TEAM_DETAIL_URL_SCHEMA = {
  period: enumParam<TimePeriod>(TIME_PERIODS, 'season'),
  from: isoDateParam(),
  to: isoDateParam(),
  // Default: ESPN's lineup order (PG, SG, SF, PF, C, G, F, UTIL, BE, IR).
  sort: stringParam('lineup_slot'),
  order: enumParam(['asc', 'desc'] as const, 'asc'),
  mode: enumParam(['daily', 'stats'] as const, 'daily'),
  // The night shown; empty = the night the page opens on.
  day: isoDateParam(),
  // The phone's tab; a computer shows every section at once.
  tab: enumParam<TeamTab>(TEAM_TABS, 'roster'),
}

/** The Team page's address, choices and data, for the desktop and the phone layout. Its players table: `useTeamBoard`. */
export function useTeamDetailPage(phone: boolean) {
  const { teamId } = useParams<{ teamId: string }>()
  const teamIdNumber = teamId ? parseInt(teamId, 10) : 0
  const [urlState, setUrlState] = useUrlState(TEAM_DETAIL_URL_SCHEMA)
  const [customRange, setCustomRange] = useState<CustomDateRange | null>(() =>
    urlState.from && urlState.to ? { start: urlState.from, end: urlState.to } : null
  )
  // A link to picked dates that names none opens the season: the server refuses a custom period without dates.
  const [timePeriod, setTimePeriod] = useState<TimePeriod>(urlState.period === 'custom' && !customRange ? 'season' : urlState.period)
  const [sortKey, setSortKey] = useState<string>(urlState.sort)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(urlState.order)
  const [mode, setMode] = useState(urlState.mode)
  // '' = the night the page opens on (kept out of the URL so a shared link always opens on the current one).
  const [pickedNight, setPickedNight] = useState<string>(urlState.day)
  const [tab, setTab] = useState<TeamTab>(urlState.tab)
  const [daysAhead, setDaysAhead] = useState<DaysAhead>(7)

  const isCustom = timePeriod === 'custom' && customRange !== null
  useEffect(() => {
    setUrlState({
      period: timePeriod,
      from: isCustom ? customRange.start : '',
      to: isCustom ? customRange.end : '',
      sort: sortKey,
      order: sortDir,
      mode,
      day: mode === 'daily' ? pickedNight : '',
      tab: phone ? tab : 'roster',
    })
  }, [setUrlState, timePeriod, isCustom, customRange, sortKey, sortDir, mode, pickedNight, phone, tab])

  // ── the team ──
  const {
    data: team, error, isLoading, currentData: periodTeam,
  } = useLiveQuery(useGetTeamDetailQuery, {
    teamId: teamIdNumber,
    time_period: timePeriod,
    ...(isCustom ? { start: customRange.start, end: customRange.end } : {}),
  }, { refetchOnFocus: true, refetchOnReconnect: true })
  const { data: leagueSummary } = useGetLeagueSummaryQuery()
  const slotPace = useMemo((): PaceContext | undefined => leagueSummary && {
    avgPace: leagueSummary.nba_avg_pace,
    gameDaysLeft: leagueSummary.nba_game_days_left,
    gameDaysElapsed: leagueSummary.nba_game_days_elapsed,
  }, [leagueSummary])

  // ── the night ──
  const today = easternToday()
  // The server says which night "tonight" is: past midnight ET it is still last night's, for a few hours.
  const slate = team?.live?.slate_date ?? today
  const seasonStart = leagueSummary?.season_start
  // Until 16:00 in Israel the page opens on last night, also once the server has moved on to the new day. '' = the server's night.
  const lastNightPlayed = teamOpeningNight()
  const openingNight = lastNightPlayed && lastNightPlayed <= slate && !(seasonStart && lastNightPlayed < seasonStart) ? lastNightPlayed : ''
  // A night still to come has no roster of its own: it shows today's.
  const nightIsAhead = pickedNight > slate
  // Past midnight the new day may or may not be ahead: the team's answer tells.
  const nightUnknown = pickedNight === today && !team && lastNightPlayed !== ''
  const askedNight = pickedNight || openingNight
  // A past night never changes, so coming back to the tab does not ask for it again.
  const nightCanChange = !askedNight || askedNight >= slate
  const {
    currentData: rosterDay, isFetching: rosterDayFetching, error: rosterDayError,
  } = useLiveQuery(
    useGetTeamRosterDayQuery,
    { teamId: teamIdNumber, ...(askedNight ? { date: askedNight } : {}) },
    { skip: mode !== 'daily' || !teamIdNumber || nightIsAhead || nightUnknown, refetchOnFocus: nightCanChange, refetchOnReconnect: nightCanChange },
  )
  const tonight = rosterDay?.last_date ?? slate
  const night = pickedNight || rosterDay?.date || openingNight || slate
  const defaultNight = openingNight || tonight
  const isTonight = rosterDay ? rosterDay.is_today : night === tonight

  // Shared with Box Scores: hides tonight's results, scores and live lines. A past night is over, so it always shows them.
  const [spoilerSetting, setNoSpoilers] = usePersistedState('boxScores.noSpoilers', false)
  const noSpoilers = spoilerSetting && isTonight && !nightIsAhead

  // Before the first tip-off tonight is a night to plan, like the ones after it.
  const tonightStarted = !!rosterDay && (
    !rosterDay.is_today || liveRosterMoment(rosterDay) !== null || rosterDay.players.some(p => p.status !== 'scheduled' && p.status !== 'no_game')
  )
  const view: BoardView =
    mode === 'stats' ? 'period'
    : nightIsAhead || (rosterDay && !tonightStarted) ? 'ahead' : 'night'
  const viewId: ViewId = mode === 'daily' ? 'night' : (timePeriod as ViewId)

  const pickNight = useCallback((date: string) => {
    setMode('daily')
    setPickedNight(date === defaultNight ? '' : date)
  }, [defaultNight])
  const pickView = (id: ViewId) => {
    if (id === 'night') setMode('daily')
    else {
      setMode('stats')
      setTimePeriod(id)
    }
    setSortKey('lineup_slot')
    setSortDir('asc')
  }

  // ── the strip of nights ──
  const { data: schedule, error: scheduleError } = useGetScheduleQuery()
  // After a server restart the past nights come in over a minute or two: asked again until they are all there.
  const [nightsPollMs, setNightsPollMs] = useState(0)
  const { currentData: pastNights } = useGetTeamRosterNightsQuery(
    teamIdNumber, { skip: !teamIdNumber, pollingInterval: nightsPollMs, skipPollingIfUnfocused: true },
  )
  const wantedPollMs = pastNights?.loading ? NIGHTS_POLL_MS : 0
  if (wantedPollMs !== nightsPollMs) setNightsPollMs(wantedPollMs)
  const games = useMemo(() => (schedule ? nbaGames(schedule) : new Map()), [schedule])
  const slates = useMemo(
    () => new Map((schedule?.calendar_days ?? []).map(day => [day.date, day.slate_size])),
    [schedule],
  )
  const firstNight = rosterDay?.first_date ?? seasonStart ?? addDays(today, -14)
  const lastGameDay = schedule?.calendar_days.at(-1)?.date ?? addDays(today, 14)
  const lastNight = lastGameDay > tonight ? lastGameDay : tonight
  // A link to a day outside the season opens the season's nearest night.
  const firstOfSeason = rosterDay?.first_date ?? seasonStart
  const nearestNight =
    schedule && pickedNight > lastNight ? lastNight
    : firstOfSeason && pickedNight && pickedNight < firstOfSeason ? firstOfSeason : pickedNight
  if (nearestNight !== pickedNight) setPickedNight(nearestNight === defaultNight ? '' : nearestNight)
  const rosterTeams = useMemo(() => (team?.players ?? []).map(p => p.pro_team).join(','), [team?.players])
  const months = useMemo(() => {
    const past = new Map<string, NightCount>((pastNights?.nights ?? []).map(n => [n.date, n]))
    const teams = rosterTeams ? rosterTeams.split(',') : []
    return stripMonths(firstNight, lastNight, tonight, date =>
      date < tonight ? past.get(date) ?? null
      : games.size > 0 && teams.length > 0 ? rosterNightCount(teams, games, date) : null)
  }, [pastNights, rosterTeams, games, firstNight, lastNight, tonight])

  // ── sorting ──
  const sort = boardSort(view, sortKey, sortDir)
  const onSort = (key: SortKey) => {
    const next = nextSort(sort, key)
    setSortKey(next.key)
    setSortDir(next.dir)
  }

  // ── choices ──
  const [showAverages, setShowAverages] = usePersistedState('teamDetail.showAverages', true)
  const [heatmap, setHeatmap] = usePersistedState('teamDetail.heatmap', true)
  const [onlyPlayed, setOnlyPlayed] = usePersistedState('teamDetail.rosterDayOnlyPlayed', false)
  /** Who counts in a period's team line; null = everyone. */
  const [counted, setCounted] = useState<ReadonlySet<string> | null>(null)
  const countable = useMemo(() => (team?.players ?? []).filter(p => p.has_data !== false), [team?.players])
  const toggleCounted = (name: string) => {
    const names = new Set(counted ?? countable.map(p => p.player_name))
    if (!names.delete(name)) names.add(name)
    setCounted(names.size === countable.length ? null : names)
  }

  return {
    phone,
    teamIdNumber,
    team,
    error,
    isLoading,
    leagueSummary,
    slotPace,
    teamCount: leagueSummary?.total_teams ?? Math.max(...Object.values(team?.category_ranks ?? {}), 1),
    /** This league's scoring categories without the percentages, in the site's order. */
    perGameCategories: orderCategories(Object.keys(team?.category_ranks ?? {}).filter(key => !PERCENTAGE_CATEGORIES.has(key))),
    slotTonight: (slot: string) => slotTonightNote(team?.live, team?.tonight, slot),
    tab,
    setTab,

    view,
    viewId,
    pickView,
    timePeriod,
    customRange,
    pickRange: (range: CustomDateRange) => {
      setCustomRange(range)
      pickView('custom')
    },
    clearRange: () => {
      setCustomRange(null)
      pickView('season')
    },
    /** The period's own numbers are here (not the last period's, still on screen while they load). */
    periodReady: periodTeam !== undefined,

    today,
    tonight,
    night,
    isTonight,
    pickNight,
    firstNight,
    lastNight,
    months,
    games,
    /** Who plays when is known: until then nobody can be said to have no game. */
    gamesReady: schedule !== undefined,
    gamesError: schedule ? undefined : scheduleError,
    slates,
    rosterDay,
    rosterDayFetching,
    rosterDayError,
    noSpoilers,
    setNoSpoilers,

    sort,
    onSort,
    resetSort: () => {
      setSortKey('lineup_slot')
      setSortDir('asc')
    },
    daysAhead,
    setDaysAhead,
    showAverages,
    setShowAverages,
    heatmap,
    setHeatmap,
    onlyPlayed,
    setOnlyPlayed,
    isCounted: (name: string) => counted === null || counted.has(name),
    toggleCounted,
  }
}

export type TeamDetailPage = ReturnType<typeof useTeamDetailPage>
