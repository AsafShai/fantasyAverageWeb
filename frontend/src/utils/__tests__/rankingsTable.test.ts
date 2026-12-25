import { describe, expect, it } from 'vitest'
import type { RankingStats } from '../../types/api'
import { getRankingCellDisplay, sortRankings } from '../rankingsTable'

const row = (team_name: string, rank: number, pts: number, ptsRank: number) => ({
  team: { team_id: rank, team_name }, rank, gp: 10, total_points: 50.5,
  stats: { PTS: pts, 'FG%': 0.4712 }, category_ranks: { PTS: ptsRank, 'FG%': 3 },
}) as unknown as RankingStats
const rows = [row('Bears', 1, 90, 12), row('ants', 2, 110, 5)]
const names = (r: RankingStats[]) => r.map(x => x.team.team_name)
const cats = ['PTS', 'FG%']

describe('sortRankings', () => {
  it('sorts a category by the number on screen: stat in standings, place in rankings', () => {
    expect(names(sortRankings(rows, 'PTS', 'desc', cats, 'standings'))).toEqual(['ants', 'Bears'])
    expect(names(sortRankings(rows, 'PTS', 'desc', cats, 'rankings'))).toEqual(['Bears', 'ants'])
  })
  it('sorts other numbers, and names whatever their case', () => {
    expect(names(sortRankings(rows, 'rank', 'desc', cats, 'standings'))).toEqual(['ants', 'Bears'])
    expect(names(sortRankings(rows, 'team', 'asc', cats, 'standings'))).toEqual(['ants', 'Bears'])
  })
})

describe('getRankingCellDisplay', () => {
  const show = (key: string, isStandings: boolean, mode: 'averages' | 'totals') => getRankingCellDisplay(rows[0], key, { categoryKeys: cats, isStandings, mode })
  it('shows averages with four decimals, and percentages alike in totals', () => {
    expect(show('PTS', true, 'averages')).toBe('90.0000')
    expect(show('FG%', true, 'totals')).toBe('47.1200%')
    expect(show('PTS', true, 'totals')).toBe('90')
  })
  it('shows the place in the rankings view, and points with one decimal', () => {
    expect(show('PTS', false, 'averages')).toBe(12)
    expect(show('total_points', false, 'averages')).toBe('50.5')
    expect(show('gp', false, 'averages')).toBe(10)
  })
})
