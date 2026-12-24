import { describe, expect, it } from 'vitest'
import type { LeagueRankings, RankingStats } from '../../../types/api'
import { slateCategoryComparison, slateComparisonHeat, slateSeasonAverages } from '../slateSeasonAverages'

function row(teamId: number, stats: Partial<RankingStats>): RankingStats {
  return {
    rank: null, category_ranks: null, stats: null,
    team: { abbrev: null, team_id: teamId, team_name: `Team ${teamId}` },
    gp: 0, fg_percentage: 0, ft_percentage: 0, three_pm: 0, reb: 0, ast: 0, stl: 0, blk: 0, pts: 0, total_points: 0,
    ...stats,
  }
}

const rankings: LeagueRankings = {
  data_date: null, date_range_start: null, date_range_end: null, actual_start_date: null, actual_end_date: null, league_team_count: null,
  last_updated: '2026-11-18',
  categories: ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'PTS'],
  averages_rankings: [
    row(1, { gp: 40, pts: 100, blk: 20, stats: { PTS: 14, 'FG%': .48 } }),
    row(2, { gp: 80, pts: 18, blk: 120, fg_percentage: .5 }),
    row(3, { gp: 0 }),
  ],
  totals_rankings: [
    row(1, { gp: 40, blk: 20 }),
    row(2, { gp: 80, blk: 120 }),
  ],
}

describe('slateSeasonAverages', () => {
  it('uses fantasy season per-game standings and averages the teams with recorded games', () => {
    const { league, team } = slateSeasonAverages(rankings, 1)
    expect(league).toMatchObject({ PTS: 16, 'FG%': .49, BLK: 1 })
    expect(team).toMatchObject({ PTS: 14, 'FG%': .48, BLK: .5 })
  })

  it('leaves unavailable values blank without hiding available league averages', () => {
    expect(slateSeasonAverages(undefined, 1)).toEqual({ league: {}, team: {} })
    const { league, team } = slateSeasonAverages({ ...rankings, totals_rankings: [] }, 3)
    expect(league.PTS).toBe(16)
    expect(league.BLK).toBeUndefined()
    expect(team).toEqual({})
  })

  it('can use a slate’s configured scoring categories instead of the default eight', () => {
    const averages = slateSeasonAverages({
      ...rankings,
      categories: ['TO'],
      averages_rankings: [row(1, { gp: 40, stats: { TO: 2 } }), row(2, { gp: 80, stats: { TO: 3 } })],
    }, 2, ['TO'])
    expect(averages).toEqual({ league: { TO: 2.5 }, team: { TO: 3 } })
  })
})

describe('slateCategoryComparison', () => {
  it('shows both benchmarks and does not color ties at the displayed precision or missing baselines', () => {
    const averages = { league: { 'FG%': .4799 }, team: {} }
    const expected = { benchmarks: { league: '48.0%', team: '—' }, comparison: undefined }
    expect(slateCategoryComparison('FG%', '48.0%', averages, 'league')).toEqual(expected)
    expect(slateCategoryComparison('FG%', '46.0%', averages, 'team')).toEqual(expected)
  })
})

describe('slateComparisonHeat', () => {
  it('increases with the gap in either direction and caps large differences', () => {
    expect(slateComparisonHeat('PTS', 21, 20)).toMatchObject({ direction: 'above' })
    expect(slateComparisonHeat('PTS', 24, 20)!.strength).toBeGreaterThan(slateComparisonHeat('PTS', 21, 20)!.strength)
    expect(slateComparisonHeat('FG%', 39, 48)).toEqual({ direction: 'below', strength: 1 })
    expect(slateComparisonHeat('FG%', 46, 48)).toEqual({ direction: 'below', strength: .25 })
  })

  it('keeps ties and missing stats neutral and scales near-zero averages safely', () => {
    expect(slateComparisonHeat('AST', 5, 5)).toBeUndefined()
    expect(slateComparisonHeat('AST', 5, Number.NaN)).toBeUndefined()
    expect(slateComparisonHeat('BLK', .1, 0)!.strength).toBeCloseTo(1 / 3)
  })
})
