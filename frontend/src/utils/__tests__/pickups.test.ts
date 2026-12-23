import { describe, expect, it } from 'vitest'
import type { Pickup } from '../../types/activity'
import { filterPickups, pickupOutcome, pickupPeriod, pickupRows, sortPickups } from '../pickups'

const pickup = (over: Partial<Pickup> = {}): Pickup => ({
  player_id: 1, name: 'One', kind: 'add', team_id: 1, from_team_id: null, now_team_id: 1, start: '2026-11-02', end: '2026-11-20',
  exit: 'on_roster', games_played: 8, totals: { PTS: 80 }, rank: 50, z: 0.5, ...over,
})
const teamName = (id: number) => `Team ${id}`
const names = (rows: { pickup: Pickup }[]) => rows.map(r => r.pickup.name)

describe('pickupRows', () => {
  it('counts a player\'s pickups and marks his last one, with a key per pickup', () => {
    const again = pickup({ start: '2026-11-02' }) // dropped and added back on the same day
    const rows = pickupRows([pickup(), again, pickup({ player_id: 2, name: 'Two' })], new Map([[1, { rank: 7 }]]))
    expect(rows.map(r => [r.count, r.isLast, r.seasonRank])).toEqual([[2, false, 7], [2, true, 7], [1, true, null]])
    expect(new Set(rows.map(r => r.key)).size).toBe(3)
  })
})

describe('filterPickups', () => {
  const rows = pickupRows([
    pickup({ games_played: 9 }), pickup({ games_played: 2, team_id: 2 }), pickup({ player_id: 2, name: 'Two', kind: 'waiver' }),
  ], new Map())
  const every = { which: 'every', teamId: null, kind: 'all', minGames: 0 } as const

  it('looks at the last pickup only, unless asked for every one', () => {
    expect(filterPickups(rows, every)).toHaveLength(3)
    expect(names(filterPickups(rows, { ...every, which: 'last' }))).toEqual(['One', 'Two'])
    // His last pickup has 2 games: an older one with enough does not stand in for it.
    expect(names(filterPickups(rows, { ...every, which: 'last', minGames: 3 }))).toEqual(['Two'])
  })

  it('filters by team and type', () => {
    expect(filterPickups(rows, { ...every, teamId: 2 })).toHaveLength(1)
    expect(names(filterPickups(rows, { ...every, kind: 'waiver' }))).toEqual(['Two'])
  })
})

describe('sortPickups', () => {
  const rows = pickupRows([
    pickup({ player_id: 1, name: 'A', rank: 9, now_team_id: null, games_played: 10, totals: { PTS: 100 } }),
    pickup({ player_id: 2, name: 'B', rank: null, now_team_id: 2, games_played: 0, totals: { PTS: 0 } }),
    pickup({ player_id: 3, name: 'C', rank: 4, now_team_id: 1, games_played: 4, totals: { PTS: 80 } }),
  ], new Map())

  it('keeps rows without a value last in both directions', () => {
    expect(names(sortPickups(rows, { key: 'rank', dir: 'asc' }, 'per_game', teamName))).toEqual(['C', 'A', 'B'])
    expect(names(sortPickups(rows, { key: 'rank', dir: 'desc' }, 'per_game', teamName))).toEqual(['A', 'C', 'B'])
    expect(names(sortPickups(rows, { key: 'now', dir: 'asc' }, 'per_game', teamName))).toEqual(['C', 'B', 'A'])
  })

  it('sorts a stat as shown: per game or total', () => {
    expect(names(sortPickups(rows, { key: 'PTS', dir: 'desc' }, 'per_game', teamName)).slice(0, 2)).toEqual(['C', 'A'])
    expect(names(sortPickups(rows, { key: 'PTS', dir: 'desc' }, 'totals', teamName)).slice(0, 2)).toEqual(['A', 'C'])
  })
})

it('says which dates a pickup covers and what became of him', () => {
  expect(pickupPeriod(pickup())).toBe('Nov 2 – today')
  expect(pickupPeriod(pickup({ exit: 'season_end' }))).toBe('Nov 2 – Nov 20')
  expect(pickupPeriod(pickup({ exit: 'traded' }))).toBe('Nov 2 – Nov 20, traded')
  expect(pickupPeriod(pickup({ exit: 'released', end: '2026-11-02' }))).toBe('Nov 2, released')

  expect(pickupOutcome(pickup())).toBe('Still there')
  expect(pickupOutcome(pickup({ exit: 'traded', now_team_id: 3 }))).toBe('Traded Nov 20')
  expect(pickupOutcome(pickup({ exit: 'traded', now_team_id: null }))).toBe('Traded Nov 20, released later')
  expect(pickupOutcome(pickup({ exit: 'released', now_team_id: null }))).toBe('Released Nov 20')
  expect(pickupOutcome(pickup({ exit: 'released', now_team_id: 1 }))).toBe('Released Nov 20, now back')
})
