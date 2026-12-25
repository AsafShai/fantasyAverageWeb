import { useEffect, useMemo, useState } from 'react'
import { useMyTeam } from '../context/MyTeamContext'
import {
  useGetTrendGameLogQuery,
  useGetTrendsCategoriesQuery,
  useGetTrendsMinutesQuery,
  useGetTrendsRegressionQuery,
  useGetTrendsUsageQuery,
} from '../store/api/fantasyApi'
import type { CountingCategory, CustomDateRange } from '../types/api'
import { countingCategoriesOf } from '../utils/categoryTrends'
import { daysBetween } from '../utils/dateRange'
import { getErrorMessage } from '../utils/errorMessage'
import {
  MAX_CUSTOM_WINDOW_DAYS, MIN_CUSTOM_WINDOW_DAYS, addDaysIso, customWindowError, eligibilityText, minGamesChoices,
} from '../utils/trendsPage'
import { TABS, TAB_MODE, type Filters, type Ownership, type TabKey } from '../utils/trendsShared'
import { usePersistedState } from './usePersistedState'
import { enumParam, intParam, useUrlState, type UrlParam } from './useUrlState'

const DEFAULT_WINDOW_DAYS = 15
const DEFAULT_BASELINE_SEASONS = 2

const windowParam: UrlParam<number> = {
  parse: (raw) => {
    const parsed = Number(raw)
    if (!Number.isInteger(parsed)) return undefined
    return parsed >= MIN_CUSTOM_WINDOW_DAYS && parsed <= MAX_CUSTOM_WINDOW_DAYS ? parsed : undefined
  },
  serialize: (value) => String(value),
  default: DEFAULT_WINDOW_DAYS,
}

const TRENDS_URL_SCHEMA = {
  mode: enumParam<TabKey>(TABS.map(([key]) => key), 'minutes'),
  window: windowParam,
  baseline: intParam(DEFAULT_BASELINE_SEASONS, [0, 1, 2]),
}

/** State, queries and filter choices of the Trends page, for the desktop tables and the phone layout. */
export function useTrendsPage(mobile: boolean) {
  const [urlState, setUrlState, urlKeys] = useUrlState(TRENDS_URL_SCHEMA)
  const urlBaseline = urlKeys.has('baseline') ? urlState.baseline : undefined
  const urlTabIsForm = TAB_MODE[urlState.mode] === 'form'
  const [tab, setTab] = useState<TabKey>(urlState.mode)
  const [nameFilter, setNameFilter] = useState('')
  const [position, setPosition] = useState<string | null>(null)
  const [positions, setPositions] = useState<string[]>([]) // phone: pick several
  const [windowDays, setWindowDays] = usePersistedState<number>(
    'trends.windowDays',
    DEFAULT_WINDOW_DAYS,
    urlKeys.has('window') ? urlState.window : undefined,
  )
  const [minGames, setMinGames] = usePersistedState('trends.minGames', 2)
  const [ownership, setOwnership] = usePersistedState<Ownership>('trends.ownership', 'all')
  // Every fantasy team by default (like Injuries); My Team is only listed first
  // in the picker, never auto-selected. Not persisted, so nothing stale to clear.
  const [fantasyTeam, setFantasyTeam] = useState<string | null>(null)
  const { myTeam } = useMyTeam()
  // one remembered choice per tab: "prior 2 seasons" is the right default when
  // judging a season line, "this season" when judging current form
  const [seasonBaseline, setSeasonBaseline] = usePersistedState(
    'trends.seasonBaseline',
    DEFAULT_BASELINE_SEASONS,
    urlTabIsForm ? undefined : urlBaseline,
  )
  const [formBaseline, setFormBaseline] = usePersistedState(
    'trends.formBaseline',
    0,
    urlTabIsForm ? urlBaseline : undefined,
  )
  const [categoryChoice, setCategoryChoice] = usePersistedState<string>('trends.category', 'PTS')
  const [customStartIso, setCustomStartIso] = useState<string | null>(null)
  const [customOpen, setCustomOpen] = useState(false)
  const [customError, setCustomError] = useState<string | null>(null)

  const regressionMode = TAB_MODE[tab]
  const isShooting = regressionMode !== undefined
  const isFormTab = regressionMode === 'form'
  const baselineSeasons = isFormTab ? formBaseline : seasonBaseline
  const setBaselineSeasons = isFormTab ? setFormBaseline : setSeasonBaseline

  useEffect(() => {
    setUrlState({
      mode: tab,
      window: windowDays,
      baseline: isShooting ? baselineSeasons : DEFAULT_BASELINE_SEASONS,
    })
  }, [setUrlState, tab, windowDays, isShooting, baselineSeasons])

  const minutesQuery = useGetTrendsMinutesQuery({ windowDays }, { skip: tab !== 'minutes' })
  const usageQuery = useGetTrendsUsageQuery({ windowDays }, { skip: tab !== 'usage' })
  const categoriesQuery = useGetTrendsCategoriesQuery({ windowDays }, { skip: tab !== 'categories' })
  const leagueCats = useMemo(
    () => countingCategoriesOf(categoriesQuery.data?.league_categories),
    [categoriesQuery.data],
  )
  const reverseCats = useMemo(
    () => new Set<string>(categoriesQuery.data?.reverse_categories ?? []),
    [categoriesQuery.data],
  )
  // a remembered category the league no longer scores falls back to the grid
  // the remembered category, or PTS / the league's first one when it isn't scored here
  const activeCategory: CountingCategory = leagueCats.find(c => c === categoryChoice)
    ?? (leagueCats.includes('PTS') ? 'PTS' : leagueCats[0])
  const regressionQuery = useGetTrendsRegressionQuery(
    { windowDays, baselineSeasons, mode: regressionMode ?? 'season' },
    { skip: !isShooting },
  )

  // The recency window always ends on the latest game day, not wall-clock
  // today — none of the three tab payloads carry that date directly, but
  // GameLogResponse does (window_start + window_days). Borrow it from
  // whichever player is first in the currently active tab's results, only
  // while the custom panel is open, so this doesn't add a request otherwise.
  const anchorSourceId = tab === 'minutes'
    ? minutesQuery.data?.items[0]?.player_id
    : tab === 'usage'
      ? usageQuery.data?.items[0]?.player_id
      : tab === 'categories'
        ? categoriesQuery.data?.items[0]?.player_id
        : regressionQuery.data?.items[0]?.player_id

  const anchorQuery = useGetTrendGameLogQuery(
    { playerId: anchorSourceId ?? 0, windowDays },
    { skip: !customOpen || anchorSourceId === undefined },
  )

  const anchorIso = useMemo(() => {
    const d = anchorQuery.data
    if (!d) return null
    return addDaysIso(d.window_start, d.window_days)
  }, [anchorQuery.data])

  const customMinStartIso = anchorIso ? addDaysIso(anchorIso, -MAX_CUSTOM_WINDOW_DAYS) : undefined

  const handleCustomApply = (range: CustomDateRange) => {
    if (!anchorIso) return
    const days = daysBetween(range.start, anchorIso)
    const problem = customWindowError(days, anchorIso)
    if (problem) {
      setCustomError(problem)
      return
    }
    setCustomError(null)
    setCustomStartIso(range.start)
    setWindowDays(days)
    setCustomOpen(false)
  }

  const selectPreset = (d: number) => {
    setWindowDays(d)
    setCustomStartIso(null)
    setCustomError(null)
    setCustomOpen(false)
  }

  // Minutes/Usage never return a player under the backend's window-games gate,
  // so a lower "Min games" there would look like it does something and doesn't.
  const minGamesFloor = tab === 'minutes'
    ? minutesQuery.data?.min_window_gp ?? 0
    : tab === 'usage'
      ? usageQuery.data?.min_window_gp ?? 0
      : tab === 'categories'
        ? categoriesQuery.data?.min_window_gp ?? 0
        : 0
  const effectiveMinGames = Math.max(minGames, minGamesFloor)

  const filters: Filters = { nameFilter, position: mobile ? null : position, positions: mobile ? positions : undefined, minG15: effectiveMinGames, ownership, fantasyTeam }

  const eligibilityRule = eligibilityText({
    windowDays,
    category: activeCategory,
    categories: tab === 'categories' ? categoriesQuery.data : undefined,
    movers: tab === 'minutes' ? minutesQuery.data : tab === 'usage' ? usageQuery.data : undefined,
    shooting: isShooting ? regressionQuery.data : undefined,
  })

  const activeQuery = tab === 'minutes' ? minutesQuery : tab === 'usage' ? usageQuery : tab === 'categories' ? categoriesQuery : regressionQuery

  // No endpoint returns a league-wide game-night count directly, so this
  // approximates it from the loaded data: the most games any single player
  // logged in the window is, in practice, the number of nights the league
  // actually played (a full-minutes player hits every one of them).
  const loadedItems = useMemo<{ games_last_15d: number; fantasy_status: string }[]>(
    () => minutesQuery.data?.items ?? usageQuery.data?.items ?? categoriesQuery.data?.items ?? regressionQuery.data?.items ?? [],
    [minutesQuery.data, usageQuery.data, categoriesQuery.data, regressionQuery.data],
  )
  const gameNights = useMemo(() => {
    return loadedItems.reduce((max, r) => Math.max(max, r.games_last_15d), 0) || null
  }, [loadedItems])

  const minGamesOptions = minGamesChoices(minGamesFloor, effectiveMinGames, gameNights, windowDays)

  const isShootingSeasonTab = tab === 'shooting-season'

  const teamOptions = useMemo(() => {
    const names = [...new Set(loadedItems.map(i => i.fantasy_status).filter(t => t !== 'FA'))].sort()
    if (!myTeam || !names.includes(myTeam.team_name)) return names
    return [myTeam.team_name, ...names.filter(name => name !== myTeam.team_name)]
  }, [loadedItems, myTeam])

  return {
    tab,
    setTab,
    isShooting,
    isFormTab,
    isShootingSeasonTab,
    isLoading: activeQuery.isLoading,
    errorMessage: activeQuery.error ? getErrorMessage(activeQuery.error, 'Failed to load trends data.') : null,
    eligibilityRule,

    filters,
    setSearch: setNameFilter,
    position,
    setPosition,
    positions,
    setPositions,
    // Free agents belong to no team, so the two filters clear each other.
    setOwnership: (key: Ownership) => { setOwnership(key); if (key === 'fa') setFantasyTeam(null) },
    fantasyTeam,
    setFantasyTeam: (team: string | null) => { setFantasyTeam(team); if (team) setOwnership('all') },
    teamOptions,
    myTeamName: myTeam?.team_name,
    minGames,
    effectiveMinGames,
    setMinGames,
    minGamesFloor,
    minGamesOptions,

    windowDays,
    selectPreset,
    gameNights,
    customStartIso,
    customOpen,
    toggleCustom: () => setCustomOpen(o => !o),
    customError,
    customMinStartIso,
    anchorIso,
    anchorLoading: anchorQuery.isFetching || anchorSourceId === undefined,
    handleCustomApply,

    minutes: minutesQuery.data?.items,
    usage: usageQuery.data?.items,
    categories: categoriesQuery.data?.items,
    regression: regressionQuery.data,
    leagueCats,
    reverseCats,
    activeCategory,
    setCategory: setCategoryChoice,
    baselineSeasons,
    setBaselineSeasons,
  }
}

export type TrendsPage = ReturnType<typeof useTrendsPage>
