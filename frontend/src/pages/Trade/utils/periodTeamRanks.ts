import type { CustomDateRange, LeagueRankings, TimePeriod } from '../../../types/api';
import { getDateNDaysAgo, presetRangeStart, todayIso } from '../../../utils/dateRange';

const PERIOD_DAYS: Partial<Record<TimePeriod, number>> = { last_7: 7, last_15: 15, last_30: 30 };

export interface RankWindow {
  startDate: string;
  endDate: string;
}

/**
 * The date window the /rankings endpoint needs to rank teams over the same
 * period the trade's player stats use. Null for the full season (team detail
 * already carries season ranks) and while a custom range is still unset.
 */
export function periodRankWindow(
  timePeriod: TimePeriod,
  customRange: CustomDateRange | null,
  seasonStart?: string | null,
  dataDate?: string | null,
  today: string = todayIso(),
): RankWindow | null {
  if (timePeriod === 'season') return null;
  if (timePeriod === 'custom') {
    return customRange ? { startDate: customRange.start, endDate: customRange.end } : null;
  }
  if (timePeriod === 'last_night') {
    const night = dataDate || getDateNDaysAgo(1);
    return { startDate: night, endDate: night };
  }
  const days = PERIOD_DAYS[timePeriod];
  if (!days) return null;
  return { startDate: presetRangeStart(days, seasonStart), endDate: today };
}

/** Each team's per-category rank in the averages rankings, keyed by team id. */
export function categoryRanksByTeam(rankings: LeagueRankings | undefined): Map<number, Record<string, number>> {
  const byTeam = new Map<number, Record<string, number>>();
  for (const row of rankings?.averages_rankings ?? []) {
    if (row.category_ranks) byTeam.set(row.team.team_id, row.category_ranks);
  }
  return byTeam;
}
