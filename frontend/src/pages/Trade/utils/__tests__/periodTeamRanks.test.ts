import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeagueRankings, RankingStats } from '../../../../types/api';
import { categoryRanksByTeam, periodRankWindow } from '../periodTeamRanks';

describe('periodRankWindow', () => {
  const today = '2026-12-04';

  // A last-N-days window counts back from the real clock, so hold it on the same day.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${today}T12:00:00`) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is null for the full season', () => {
    expect(periodRankWindow('season', null, '2026-10-20', undefined, today)).toBeNull();
  });

  it('ends today for a last-N-days period', () => {
    expect(periodRankWindow('last_15', null, '2026-10-20', undefined, today)).toEqual({
      startDate: expect.any(String),
      endDate: today,
    });
  });

  it('never starts before the season', () => {
    const window = periodRankWindow('last_30', null, '2026-12-01', undefined, today);
    expect(window?.startDate).toBe('2026-12-01');
  });

  it('uses the last scored night for last night', () => {
    expect(periodRankWindow('last_night', null, '2026-10-20', '2026-12-03', today)).toEqual({
      startDate: '2026-12-03',
      endDate: '2026-12-03',
    });
  });

  it('uses the custom range, and waits while it is unset', () => {
    expect(periodRankWindow('custom', { start: '2026-11-01', end: '2026-11-10' }, undefined, undefined, today)).toEqual({
      startDate: '2026-11-01',
      endDate: '2026-11-10',
    });
    expect(periodRankWindow('custom', null, undefined, undefined, today)).toBeNull();
  });
});

describe('categoryRanksByTeam', () => {
  it('keys the averages ranks by team id', () => {
    const row = (team_id: number, ranks?: Record<string, number>) =>
      ({ team: { team_id, team_name: `T${team_id}` }, category_ranks: ranks }) as RankingStats;
    const rankings = {
      averages_rankings: [row(1, { PTS: 10, REB: 2 }), row(2)],
      totals_rankings: [row(1, { PTS: 1, REB: 1 })],
    } as unknown as LeagueRankings;

    const byTeam = categoryRanksByTeam(rankings);
    expect(byTeam.get(1)).toEqual({ PTS: 10, REB: 2 });
    expect(byTeam.has(2)).toBe(false);
    expect(categoryRanksByTeam(undefined).size).toBe(0);
  });
});
