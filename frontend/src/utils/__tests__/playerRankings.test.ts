import { describe, it, expect } from 'vitest'
import { seasonReferencePool, computePlayerRankings, getPlayerRankSummary, partitionByDataAvailability, scoreAgainstPool, DEFAULT_CATEGORIES as CATEGORIES } from '../playerRankings'
import type { Player } from '../../types/api'
import type { RankingsConfig } from '../playerRankings'

function makePlayer(overrides: {
  name?: string
  pts?: number
  reb?: number
  ast?: number
  stl?: number
  blk?: number
  three_pm?: number
  fg_percentage?: number
  ft_percentage?: number
  gp?: number
  minutes?: number
  positions?: string[]
}): Player {
  return {
    player_name: overrides.name ?? 'Player',
    pro_team: 'LAL',
    positions: overrides.positions ?? ['PG'],
    stats: {
      pts: overrides.pts ?? 20,
      reb: overrides.reb ?? 5,
      ast: overrides.ast ?? 5,
      stl: overrides.stl ?? 1,
      blk: overrides.blk ?? 0.5,
      three_pm: overrides.three_pm ?? 2,
      fg_percentage: overrides.fg_percentage ?? 0.47,
      ft_percentage: overrides.ft_percentage ?? 0.85,
      fgm: 8, fga: 17, ftm: 4, fta: 5,
      minutes: overrides.minutes ?? 30,
      gp: overrides.gp ?? 70,
    },
    team_id: 1,
    status: 'ONTEAM',
  }
}

const defaultWeights = Object.fromEntries(CATEGORIES.map(c => [c, 1])) as Record<typeof CATEGORIES[number], number>

const defaultConfig: RankingsConfig = {
  calcMode: 'per_game',
  minGp: 0,
  minMin: 0,
  position: null,
  weights: defaultWeights,
}

function makePlayers(n: number): Player[] {
  return Array.from({ length: n }, (_, i) =>
    makePlayer({ name: `P${i}`, pts: i + 1, gp: 70 })
  )
}

describe('computePlayerRankings', () => {
  it('caps at 300 (two-pass reference pool) with a large pool — display limit is applied by the caller, not here', () => {
    const players = makePlayers(400)
    const result = computePlayerRankings(players, defaultConfig)
    expect(result.length).toBe(300)
  })

  it('returns all players when pool < 300', () => {
    const players = makePlayers(10)
    const result = computePlayerRankings(players, defaultConfig)
    expect(result.length).toBe(10)
  })

  it('sorts by totalZ descending', () => {
    const players = [
      makePlayer({ name: 'Low', pts: 5 }),
      makePlayer({ name: 'High', pts: 40 }),
      makePlayer({ name: 'Mid', pts: 20 }),
    ]
    const result = computePlayerRankings(players, defaultConfig)
    expect(result[0].player.player_name).toBe('High')
    expect(result[result.length - 1].player.player_name).toBe('Low')
  })

  it('minGp filter excludes low-GP players', () => {
    const players = [
      makePlayer({ name: 'Active', gp: 60 }),
      makePlayer({ name: 'Injured', gp: 5 }),
    ]
    const result = computePlayerRankings(players, { ...defaultConfig, minGp: 20 })
    expect(result.some(r => r.player.player_name === 'Injured')).toBe(false)
    expect(result.some(r => r.player.player_name === 'Active')).toBe(true)
  })

  it('minMin filter excludes low-minutes players', () => {
    const players = [
      makePlayer({ name: 'Starter', minutes: 30 }),
      makePlayer({ name: 'GLeague', minutes: 5 }),
    ]
    const result = computePlayerRankings(players, { ...defaultConfig, minMin: 15 })
    expect(result.some(r => r.player.player_name === 'GLeague')).toBe(false)
  })

  it('position filter excludes players not at that position', () => {
    const players = [
      makePlayer({ name: 'Guard', positions: ['PG', 'SG'] }),
      makePlayer({ name: 'Big', positions: ['PF', 'C'] }),
    ]
    const result = computePlayerRankings(players, { ...defaultConfig, position: 'PG' })
    expect(result.some(r => r.player.player_name === 'Big')).toBe(false)
    expect(result.some(r => r.player.player_name === 'Guard')).toBe(true)
  })

  it('positions filter keeps players at any of the picked positions', () => {
    const players = [
      makePlayer({ name: 'Guard', positions: ['PG', 'SG'] }),
      makePlayer({ name: 'Wing', positions: ['SF'] }),
      makePlayer({ name: 'Big', positions: ['PF', 'C'] }),
    ]
    const names = computePlayerRankings(players, { ...defaultConfig, positions: ['SG', 'C'] }).map(r => r.player.player_name).sort()
    expect(names).toEqual(['Big', 'Guard'])
    expect(computePlayerRankings(players, { ...defaultConfig, positions: [] })).toHaveLength(3)
  })

  it('punted category (weight=0) contributes 0 to totalZ', () => {
    const players = [
      makePlayer({ name: 'A', pts: 40, ast: 1 }),
      makePlayer({ name: 'B', pts: 5, ast: 20 }),
    ]
    const puntPts = { ...defaultWeights, PTS: 0 }
    const result = computePlayerRankings(players, { ...defaultConfig, weights: puntPts })
    expect(result[0].player.player_name).toBe('B')
    expect(result[0].zScores.PTS).toBeDefined()
  })

  it('per_game mode divides counting stats by GP', () => {
    const players = [
      makePlayer({ name: 'HighVolume', pts: 2000, gp: 100 }),
      makePlayer({ name: 'LowGames', pts: 600, gp: 20 }),
    ]
    const perGameResult = computePlayerRankings(players, { ...defaultConfig, calcMode: 'per_game' })
    const totalsResult = computePlayerRankings(players, { ...defaultConfig, calcMode: 'totals' })
    expect(perGameResult[0].player.player_name).toBe('LowGames')
    expect(totalsResult[0].player.player_name).toBe('HighVolume')
  })

  it('fg_percentage is not divided by GP in per_game mode', () => {
    const players = [
      makePlayer({ name: 'A', fg_percentage: 0.6, gp: 10 }),
      makePlayer({ name: 'B', fg_percentage: 0.4, gp: 80 }),
    ]
    const result = computePlayerRankings(players, { ...defaultConfig, calcMode: 'per_game' })
    expect(result[0].player.player_name).toBe('A')
  })

  it('two-pass: pool >= 300 uses top-300 as second reference', () => {
    const players = makePlayers(350)
    const result = computePlayerRankings(players, defaultConfig)
    expect(result.length).toBe(300)
    expect(result[0].player.player_name).toBe('P349')
  })

  it('single pass when filtered pool < 300', () => {
    const players = makePlayers(50)
    const result = computePlayerRankings(players, defaultConfig)
    expect(result.length).toBe(50)
  })

  it('each player has zScores for all categories', () => {
    const players = makePlayers(5)
    const result = computePlayerRankings(players, defaultConfig)
    for (const ranked of result) {
      for (const cat of CATEGORIES) {
        expect(ranked.zScores[cat]).toBeDefined()
        expect(typeof ranked.zScores[cat]).toBe('number')
      }
    }
  })

  it('returns empty array when all players filtered out', () => {
    const players = makePlayers(5)
    const result = computePlayerRankings(players, { ...defaultConfig, minGp: 999 })
    expect(result).toEqual([])
  })
})

describe('partitionByDataAvailability', () => {
  it('separates has_data: false players into excluded', () => {
    const players = [
      makePlayer({ name: 'Available' }),
      { ...makePlayer({ name: 'NoData' }), has_data: false },
      makePlayer({ name: 'AlsoAvailable' }),
    ]
    const { available, excluded } = partitionByDataAvailability(players)
    expect(available.map(p => p.player_name)).toEqual(['Available', 'AlsoAvailable'])
    expect(excluded.map(p => p.player_name)).toEqual(['NoData'])
  })

  it('treats undefined has_data as available (backwards compatible)', () => {
    const players = [makePlayer({ name: 'Legacy' })]
    const { available, excluded } = partitionByDataAvailability(players)
    expect(available).toHaveLength(1)
    expect(excluded).toHaveLength(0)
  })

  it('treats has_data: true explicitly as available', () => {
    const players = [{ ...makePlayer({ name: 'Zeroed' }), has_data: true, stats: { ...makePlayer({}).stats, gp: 0, pts: 0 } }]
    const { available, excluded } = partitionByDataAvailability(players)
    expect(available).toHaveLength(1)
    expect(excluded).toHaveLength(0)
  })

  it('returns empty partitions for an empty input', () => {
    const { available, excluded } = partitionByDataAvailability([])
    expect(available).toEqual([])
    expect(excluded).toEqual([])
  })
})

describe('computePlayerRankings — dynamic categories', () => {
  function makePlayerWithTO(name: string, to: number, pts: number): Player {
    return {
      player_name: name,
      pro_team: 'LAL',
      positions: ['PG'],
      stats: {
        pts, reb: 5, ast: 5, stl: 1, blk: 0.5, three_pm: 2,
        fg_percentage: 0.47, ft_percentage: 0.85,
        fgm: 8, fga: 17, ftm: 4, fta: 5,
        minutes: 30, gp: 70,
        stats: { 'FG%': 0.47, 'FT%': 0.85, '3PM': 2, AST: 5, REB: 5, STL: 1, BLK: 0.5, PTS: pts, TO: to },
      },
      team_id: 1,
      status: 'ONTEAM',
    }
  }

  it('ranks over an arbitrary extra category (TO) when passed explicitly', () => {
    const categories = [...CATEGORIES, 'TO']
    const players = [
      makePlayerWithTO('LowTO', 20, 100),
      makePlayerWithTO('HighTO', 200, 100),
    ]
    const weights = Object.fromEntries(categories.map(c => [c, c === 'TO' ? 1 : 0])) as Record<string, number>
    const result = computePlayerRankings(players, { ...defaultConfig, weights }, categories)
    // Only TO has weight -> whichever has the higher raw TO value scores
    // higher here (this util doesn't know TO is "lower is better" — that's
    // handled server-side via ESPN's isReverseItem, same as team rankings).
    expect(result[0].player.player_name).toBe('HighTO')
    expect(result[0].zScores.TO).toBeGreaterThan(result[1].zScores.TO)
  })

  it('falls back to the fixed field when stats.stats is missing a category', () => {
    const legacyPlayer = makePlayer({ name: 'Legacy', pts: 30 })
    const result = computePlayerRankings([legacyPlayer], defaultConfig)
    expect(result[0].zScores.PTS).toBeDefined()
  })
})

describe('reverse-scored categories', () => {
  const TO_CATEGORIES = [...CATEGORIES, 'TO']
  const toWeights = Object.fromEntries(TO_CATEGORIES.map(c => [c, 1])) as Record<string, number>

  function withTurnovers(name: string, to: number): Player {
    const p = makePlayer({ name })
    p.stats.stats = { TO: to }
    return p
  }

  it('scores fewer turnovers higher, not lower', () => {
    const players = [withTurnovers('Careless', 300), withTurnovers('Careful', 60)]
    const config: RankingsConfig = { ...defaultConfig, weights: toWeights }

    const ranked = computePlayerRankings(players, config, TO_CATEGORIES, new Set(['TO']))
    const careful = ranked.find(r => r.player.player_name === 'Careful')!
    const careless = ranked.find(r => r.player.player_name === 'Careless')!

    expect(careful.zScores['TO']).toBeGreaterThan(0)
    expect(careless.zScores['TO']).toBeLessThan(0)
    expect(careful.totalZ).toBeGreaterThan(careless.totalZ)
  })

  it('leaves non-reverse categories untouched', () => {
    const players = [withTurnovers('Careless', 300), withTurnovers('Careful', 60)]
    const config: RankingsConfig = { ...defaultConfig, weights: toWeights }

    const ranked = computePlayerRankings(players, config, TO_CATEGORIES, new Set())
    const careful = ranked.find(r => r.player.player_name === 'Careful')!

    expect(careful.zScores['TO']).toBeLessThan(0)
  })
})

describe('getPlayerRankSummary', () => {
  const withId = (p: Player, id: number): Player => ({ ...p, player_id: id })

  it('matches the rankings page default view (rank, totalZ, category z)', () => {
    const players = [
      withId(makePlayer({ name: 'Star', pts: 30 * 70, positions: ['PG', 'SG'] }), 1),
      withId(makePlayer({ name: 'Mid', pts: 20 * 70, positions: ['SG'] }), 2),
      withId(makePlayer({ name: 'Low', pts: 10 * 70, positions: ['C'] }), 3),
    ]
    const weights = Object.fromEntries(CATEGORIES.map(c => [c, 1]))
    const ranked = computePlayerRankings(players, { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights })

    const summary = getPlayerRankSummary(players, 2, CATEGORIES)!
    expect(summary.rank).toBe(2)
    expect(summary.poolSize).toBe(3)
    expect(summary.totalZ).toBeCloseTo(ranked[1].totalZ)
    expect(summary.zScores['PTS']).toBeCloseTo(ranked[1].zScores['PTS'])
  })

  it('follows saved category weights: a punt reorders the rank, each category keeps its own Z', () => {
    const players = [
      withId(makePlayer({ name: 'Scorer', pts: 30 * 70, reb: 2 * 70 }), 1),
      withId(makePlayer({ name: 'Boards', pts: 10 * 70, reb: 12 * 70 }), 2),
      withId(makePlayer({ name: 'Mid', pts: 20 * 70, reb: 7 * 70 }), 3),
    ]
    const even = getPlayerRankSummary(players, 2, CATEGORIES)!
    const puntPts = { ...Object.fromEntries(CATEGORIES.map(c => [c, 1])), PTS: 0 }
    const punted = getPlayerRankSummary(players, 2, CATEGORIES, new Set(), puntPts)!
    const ranked = computePlayerRankings(players, { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights: puntPts })
    expect(punted.rank).toBe(1)
    expect(punted.totalZ).toBeCloseTo(ranked[0].totalZ)
    expect(punted.zScores['PTS']).toBeCloseTo(even.zScores['PTS'])
  })

  it('ranks the player within each eligible position', () => {
    const players = [
      withId(makePlayer({ name: 'Star', pts: 30 * 70, positions: ['PG', 'SG'] }), 1),
      withId(makePlayer({ name: 'Mid', pts: 20 * 70, positions: ['SG', 'SF'] }), 2),
      withId(makePlayer({ name: 'Low', pts: 10 * 70, positions: ['C'] }), 3),
    ]
    expect(getPlayerRankSummary(players, 2, CATEGORIES)!.positionRanks).toEqual([
      { position: 'SG', rank: 2 },
      { position: 'SF', rank: 1 },
    ])
  })

  it('scores a player past the top-300 cut against the ranked pool, with no rank', () => {
    const players = Array.from({ length: 320 }, (_, i) => withId(makePlayer({ name: `P${i}`, pts: (320 - i) * 70 }), i + 1))
    const summary = getPlayerRankSummary(players, 320, CATEGORIES)!
    expect(summary.rank).toBeNull()
    expect(summary.poolSize).toBe(300)
    const weights = Object.fromEntries(CATEGORIES.map(c => [c, 1]))
    const pool = computePlayerRankings(players, { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights }).map(r => r.player)
    expect(summary.totalZ).toBeCloseTo(scoreAgainstPool(players[319], pool, 'per_game', weights))
  })

  it('returns null for an unknown player or one with no games', () => {
    const players = [withId(makePlayer({ name: 'A' }), 1), withId(makePlayer({ name: 'B', gp: 0 }), 2)]
    expect(getPlayerRankSummary(players, 99, CATEGORIES)).toBeNull()
    expect(getPlayerRankSummary(players, 2, CATEGORIES)).toBeNull()
  })
})

describe('seasonReferencePool', () => {
  const full = () => Array.from({ length: 320 }, (_, i) => makePlayer({ name: `p${i}`, pts: 5 + i }))
  const weights = Object.fromEntries(CATEGORIES.map(cat => [cat, 1]))
  const config: RankingsConfig = { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights }

  it('is the season ranking of players who have played, worked out once per list', () => {
    const season = full()
    const ranked = computePlayerRankings(season, config, CATEGORIES)
    const pool = seasonReferencePool(season, CATEGORIES)
    expect(pool).toHaveLength(300)
    expect(pool).toEqual(ranked.map(r => r.player))
    expect(seasonReferencePool(season, CATEGORIES)).toBe(pool)
    // A line from that pool scores what the season view gives it.
    expect(scoreAgainstPool(ranked[0].player, pool, 'per_game', weights, CATEGORIES)).toBeCloseTo(ranked[0].totalZ)
  })

  it('leaves out players with no data and players with no games', () => {
    const season = full()
    const idle = { ...makePlayer({ name: 'idle', pts: 99 }), has_data: false }
    const unplayed = Array.from({ length: 50 }, (_, i) => makePlayer({ name: `zero${i}`, pts: 0, gp: 0, minutes: 0 }))
    expect(seasonReferencePool([...season, idle, ...unplayed], CATEGORIES)).toEqual(seasonReferencePool(season, CATEGORIES))
  })

  it('uses everyone who has played from the first nights, and is empty with fewer than two', () => {
    const unplayed = Array.from({ length: 50 }, (_, i) => makePlayer({ name: `zero${i}`, gp: 0, minutes: 0 }))
    const early = full().slice(0, 40)
    expect(seasonReferencePool([...early, ...unplayed], CATEGORIES)).toHaveLength(40)
    expect(seasonReferencePool([early[0], ...unplayed], CATEGORIES)).toEqual([])
  })
})
