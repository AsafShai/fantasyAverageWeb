import type { CategoryResponse, CountingCategory, MinutesResponse, RegressionResponse, UsageResponse } from '../types/api'
import { formatShort, toLocalIso } from './dateRange'

/** Rules of the Trends page's own controls: the custom window, "Min games" and the line on who can be listed. */

export const MIN_CUSTOM_WINDOW_DAYS = 5
export const MAX_CUSTOM_WINDOW_DAYS = 60

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() + days)
  return toLocalIso(dt)
}

/** What is wrong with a custom window of `days` ending on `anchorIso`, or null when it is fine. */
export function customWindowError(days: number, anchorIso: string): string | null {
  if (days >= MIN_CUSTOM_WINDOW_DAYS && days <= MAX_CUSTOM_WINDOW_DAYS) return null
  return `That's ${days} day${days === 1 ? '' : 's'} — pick a start between ${MIN_CUSTOM_WINDOW_DAYS} and ${MAX_CUSTOM_WINDOW_DAYS} days before ${formatShort(anchorIso)}.`
}

/**
 * Picker choices run from the tab's floor up to the window's game nights —
 * more games than nights played can't exist. With no data yet (early season)
 * fall back to roughly every other day. The saved value is always offered so
 * the select never shows a blank.
 */
export function minGamesChoices(floor: number, current: number, gameNights: number | null, windowDays: number): number[] {
  const cap = Math.max(gameNights ?? Math.ceil(windowDays / 2), current)
  return Array.from({ length: cap - floor + 1 }, (_, i) => floor + i)
}

/**
 * Who can appear at all on the active tab — shown above the table always,
 * so the rule stays visible once players start to qualify.
 */
export function eligibilityText({ windowDays, category, categories, movers, shooting }: {
  windowDays: number
  category: CountingCategory
  categories?: Pick<CategoryResponse, 'min_season_gp' | 'min_window_gp' | 'min_delta'>
  movers?: Pick<MinutesResponse | UsageResponse, 'min_season_gp' | 'min_window_gp'>
  shooting?: Pick<RegressionResponse, 'mode' | 'min_window_attempts' | 'min_baseline_attempts' | 'min_season_attempts'>
}): string | null {
  if (categories) {
    return `Shows players with ${categories.min_season_gp}+ games this season and ${categories.min_window_gp}+ in the last ${windowDays} days, and a change of ${(categories.min_delta[category] ?? 0).toFixed(1)}+ ${category} per game, up or down.`
  }
  if (movers) return `Shows players with ${movers.min_season_gp}+ games this season and ${movers.min_window_gp}+ in the last ${windowDays} days.`
  if (shooting?.mode === 'form') {
    return `Shows players with ${shooting.min_window_attempts}+ shots in the last ${windowDays} days and ${shooting.min_baseline_attempts}+ before that.`
  }
  if (shooting) {
    return `Shows players with ${shooting.min_season_attempts['3P%']}+ threes, ${shooting.min_season_attempts['FT%']}+ free throws or ${shooting.min_season_attempts['FG%']}+ field goals attempted this season.`
  }
  return null
}
