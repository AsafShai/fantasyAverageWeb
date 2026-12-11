// Data and the shared Baseline choice for the player page's Shooting tab (desktop and phone).
import { useGetShootingBreakdownQuery } from '../../store/api/fantasyApi'
import { usePersistedState } from '../../hooks/usePersistedState'
import type { CustomDateRange, TimePeriod } from '../../types/api'

export const BOARD_LINK = '/trends?mode=shooting-season'
/** Same remembered choice as Trends → Shooting · Season (2 = prior 2 seasons, 1 = last season only). */
export const BASELINE_KEY = 'trends.seasonBaseline'

/** The tab's data for the page's time frame, and the Baseline choice shared with the board. */
export function useShootingTab(playerId: string, timePeriod: TimePeriod = 'season', customRange: CustomDateRange | null = null) {
  const id = Number(playerId)
  const custom = timePeriod === 'custom'
  const query = useGetShootingBreakdownQuery(
    { playerId: id, time_period: timePeriod, ...(custom && customRange ? { start: customRange.start, end: customRange.end } : {}) },
    { skip: !Number.isFinite(id) || id <= 0 || (custom && !customRange) },
  )
  const [baselineSeasons, setBaselineSeasons] = usePersistedState<number>(BASELINE_KEY, 2)
  // the board also stores 0 for its Form tab elsewhere; the season choices are 2 and 1
  const choice = baselineSeasons === 1 ? 1 : 2
  return { ...query, choice, setChoice: setBaselineSeasons }
}

/** 404 = no games this season: say so plainly instead of showing an error. */
export function isNoGames(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'status' in error && (error as { status: unknown }).status === 404
}
