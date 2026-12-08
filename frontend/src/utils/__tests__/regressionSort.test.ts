import { describe, expect, it } from 'vitest'
import type { RegressionPlayerGroup, RegressionStatItem } from '../../types/api'
import { NORMALIZES_COL, normalizeDelta, sortRegressionGroups, type Filters } from '../trendsShared'

// Shooting · Season board: a column that shows signed numbers must sort by the
// sign too (all gains, then all losses), not by size alone.

const stat = (s: RegressionStatItem['stat'], dev: number, att: number): RegressionStatItem => ({
  stat: s, current_pct: 40 + dev, baseline_pct: 40, dev, attempts_per_game: att,
  drift_score: (att * Math.abs(dev)) / 100, z: null,
} as RegressionStatItem)

const player = (id: number, stats: RegressionStatItem[]): RegressionPlayerGroup => ({
  player_id: id, player_name: `P${id}`, pro_team: 'ATL', position: 'G',
  games_last_15d: 5, fantasy_status: 'FA', stats,
} as unknown as RegressionPlayerGroup)

const FILTERS = { nameFilter: '', position: null, positions: [], minG15: 0, ownership: 'all', fantasyTeam: null } as unknown as Filters

// One stat each, so the order of the shown values is the order of the groups.
const ITEMS = [
  player(1, [stat('FG%', 8, 10)]),   // hot, high volume: normalizes to -0.80 FGM/g
  player(2, [stat('3P%', -10, 6)]),  // cold: +0.60 3PM/g
  player(3, [stat('FT%', 2, 8)]),    // -0.16 FTM/g
  player(4, [stat('FG%', -3, 15)]),  // +0.45 FGM/g
]

const shown = (col: string, asc: boolean, get: (s: RegressionStatItem) => number) =>
  sortRegressionGroups(ITEMS, FILTERS, 'all', col, asc, false).map(g => get(g.stats[0]))

const isSorted = (xs: number[], asc: boolean) => xs.every((x, i) => i === 0 || (asc ? xs[i - 1] <= x : xs[i - 1] >= x))

describe('sortRegressionGroups, Season tab', () => {
  it('Δ vs baseline: hottest first, coldest last, and the reverse', () => {
    expect(shown('dev', false, s => s.dev)).toEqual([8, 2, -3, -10])
    expect(shown('dev', true, s => s.dev)).toEqual([-10, -3, 2, 8])
  })

  it('If it normalizes: sorts by the signed makes/game it shows, gains and losses not mixed', () => {
    const desc = shown(NORMALIZES_COL, false, normalizeDelta)
    const asc = shown(NORMALIZES_COL, true, normalizeDelta)
    expect(isSorted(desc, false)).toBe(true)
    expect(isSorted(asc, true)).toBe(true)
    expect(desc.map(Math.sign)).toEqual([1, 1, -1, -1])
  })
})

describe('sortRegressionGroups, How unusual and Hide normal ups and downs', () => {
  const withSigma = (s: RegressionStatItem, sigma: number | null) => ({ ...s, sigma }) as RegressionStatItem
  const LUCK = [
    player(1, [withSigma(stat('FG%', -6, 17), -2.1)]),
    player(2, [withSigma(stat('3P%', 3, 6), 0.8)]),
    player(3, [withSigma(stat('FT%', 9, 3), null)]),  // no luck test: sorts last either way
    player(4, [withSigma(stat('FG%', 7, 12), 1.9)]),
  ]
  const ids = (col: string, asc: boolean, hide: number | null = null) =>
    sortRegressionGroups(LUCK, FILTERS, 'all', col, asc, false, hide).map(g => g.group.player_id)

  it('sorts by the signed luck test, rows without one last', () => {
    expect(ids('sigma', false)).toEqual([4, 2, 1, 3])
    expect(ids('sigma', true)).toEqual([1, 2, 4, 3])
  })

  it('hides swings inside the normal range, keeps rows it cannot judge', () => {
    expect(ids('dev', false, 1.5).sort()).toEqual([1, 3, 4])
  })
})
