import { describe, it, expect } from 'vitest'
import { buildDraftBoard, buildScoredPicks, buildTeamDiffRanking, buildTeamGrades, topSteals, topBusts } from '../draftReport'
import { computePlayerRankings, DEFAULT_CATEGORIES, type RankingCategory } from '../playerRankings'
import type { Player, DraftPick } from '../../types/api'

function makePlayer(overrides: {
  name?: string
  pts?: number
  gp?: number
  minutes?: number
  has_data?: boolean
}): Player {
  return {
    player_name: overrides.name ?? 'Player',
    pro_team: 'LAL',
    positions: ['PG'],
    stats: {
      pts: overrides.pts ?? 20,
      reb: 5, ast: 5, stl: 1, blk: 0.5, three_pm: 2,
      fg_percentage: 0.47, ft_percentage: 0.85,
      fgm: 8, fga: 17, ftm: 4, fta: 5,
      minutes: overrides.minutes ?? 30,
      gp: overrides.gp ?? 70,
    },
    team_id: 1,
    status: 'ONTEAM',
    has_data: overrides.has_data ?? true,
  }
}

function makePick(overrides: { pick: number; player_name: string; team_id?: number; team_name?: string; round?: number }): DraftPick {
  return {
    player_id: null,
    pick: overrides.pick,
    round: overrides.round ?? 1,
    team_id: overrides.team_id ?? 1,
    team_name: overrides.team_name ?? 'Team A',
    player_name: overrides.player_name,
  }
}

// A pool of "filler" players spread evenly around the mean so a standout
// player's z-score (and thus rank/diff/badge) is predictable and stable.
function fillerPool(n: number, teamId = 2): Player[] {
  return Array.from({ length: n }, (_, i) =>
    makePlayer({ name: `Filler ${i}`, pts: 10 + (i % 5), gp: 70 })
  ).map(p => ({ ...p, team_id: teamId }))
}

describe('buildScoredPicks', () => {
  it('uses the draft player ID, with a season pool fallback for cached draft responses', () => {
    const [old, current] = buildScoredPicks(
      [makePick({ pick: 1, player_name: 'Inactive' }), { ...makePick({ pick: 2, player_name: 'Missing from pool' }), player_id: 456 }],
      [{ ...makePlayer({ name: 'Inactive', gp: 0 }), player_id: 123 }],
      'per_game',
    )
    expect([old.player_id, current.player_id]).toEqual([123, 456])
    expect([old.badge, current.badge]).toEqual(['DNP', 'DNP'])
  })

  it('ranks a standout early pick as a steal when picked late', () => {
    const star = makePlayer({ name: 'Star', pts: 40, gp: 70 })
    const picks = [makePick({ pick: 150, player_name: 'Star' })]
    const [scored] = buildScoredPicks(picks, [star, ...fillerPool(30)], 'per_game')

    expect(scored.valueRank).toBe(1)
    expect(scored.diff).toBe(149)
    expect(scored.badge).toBe('Steal')
  })

  it('shows under 10 GP as Low GP but keeps them in everyone else’s season rank', () => {
    const hurt = makePlayer({ name: 'Hurt Guy', pts: 80, gp: 5 })
    const star = makePlayer({ name: 'Star', pts: 40, gp: 70 })
    const pool = [hurt, star, ...fillerPool(30)]
    const weights = Object.fromEntries(DEFAULT_CATEGORIES.map(c => [c, 1])) as Record<RankingCategory, number>
    const ranked = computePlayerRankings(pool, {
      calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights,
    })
    const scored = buildScoredPicks([
      makePick({ pick: 10, player_name: 'Hurt Guy', team_id: 1, team_name: 'Team A' }),
      makePick({ pick: 11, player_name: 'Star', team_id: 1, team_name: 'Team A' }),
    ], pool, 'per_game')
    const hurtPick = scored.find(p => p.player_name === 'Hurt Guy')!
    const starPick = scored.find(p => p.player_name === 'Star')!

    expect(hurtPick.badge).toBe('Low GP')
    expect(hurtPick.valueRank).toBeNull()
    expect(hurtPick.diff).toBeNull()
    expect(starPick.valueRank).toBe(ranked.findIndex(r => r.player.player_name === 'Star') + 1)
    expect(starPick.valueRank).toBeGreaterThan(1)

    const [team] = buildTeamDiffRanking(scored)
    expect(team.n).toBe(1)
    expect(team.unranked.map(u => u.player_name)).toEqual(['Hurt Guy'])
  })

  it('leaves a player under the rankings minimum unranked', () => {
    const hurt = makePlayer({ name: 'Hurt Guy', pts: 30, gp: 5 })
    const picks = [makePick({ pick: 10, player_name: 'Hurt Guy' })]
    const [scored] = buildScoredPicks(picks, [hurt, ...fillerPool(30)], 'per_game', { minGp: 10 })

    expect(scored.badge).toBe('Low GP')
    expect(scored.valueRank).toBeNull()
    expect(scored.gp).toBe(5)
  })

  it('shows a zero-GP player as DNP even when the rank pool includes them', () => {
    const dnp = makePlayer({ name: 'Zero GP', gp: 0, minutes: 0 })
    const pool = [dnp, ...fillerPool(30)]
    const picks = [makePick({ pick: 10, player_name: 'Zero GP' })]
    const [scored] = buildScoredPicks(picks, pool, 'per_game')

    expect(scored.badge).toBe('DNP')
    expect(scored.valueRank).toBeNull()
    expect(scored.diff).toBeNull()
    expect(scored.gp).toBe(0)
  })

  it('marks a zero-GP player as DNP when the rankings minimum excludes them', () => {
    const dnp = makePlayer({ name: 'Zero GP', gp: 0, minutes: 0 })
    const picks = [makePick({ pick: 10, player_name: 'Zero GP' })]
    const [scored] = buildScoredPicks(picks, [dnp, ...fillerPool(30)], 'per_game', { minGp: 1 })

    expect(scored.badge).toBe('DNP')
    expect(scored.valueRank).toBeNull()
    expect(scored.diff).toBeNull()
  })

  it('marks a player entirely absent from the pool as DNP', () => {
    const picks = [makePick({ pick: 10, player_name: 'Never Drafted Reality' })]
    const [scored] = buildScoredPicks(picks, fillerPool(30), 'per_game')

    expect(scored.badge).toBe('DNP')
    expect(scored.gp).toBeNull()
    expect(scored.totalZ).toBeNull()
  })

  it('excludes players with has_data=false from the ranking pool', () => {
    const noData = makePlayer({ name: 'No Data', has_data: false, gp: 70 })
    const picks = [makePick({ pick: 10, player_name: 'No Data' })]
    const [scored] = buildScoredPicks(picks, [noData, ...fillerPool(30)], 'per_game')

    expect(scored.badge).toBe('DNP')
  })

  it('ranks a qualified player beyond the 300-player display cap correctly (not INJ)', () => {
    const bench = makePlayer({ name: 'Deep Bench', pts: 5, gp: 20 })
    const picks = [makePick({ pick: 300, player_name: 'Deep Bench' })]
    // 350 filler players forces computePlayerRankings' internal top-300 cap
    const [scored] = buildScoredPicks(picks, [bench, ...fillerPool(350)], 'per_game')

    expect(scored.badge).not.toBe('INJ')
    expect(scored.valueRank).not.toBeNull()
    expect(scored.gp).toBe(20)
  })

  it('numbers players past the top 300 after the Player Rankings list', () => {
    const scrub = makePlayer({ name: 'Scrub', pts: 1, gp: 70 })
    const pool = [scrub, ...fillerPool(350)]
    const weights = Object.fromEntries(DEFAULT_CATEGORIES.map(c => [c, 1])) as Record<RankingCategory, number>
    const ranked = computePlayerRankings(pool, {
      calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights,
    })
    const [scored] = buildScoredPicks([makePick({ pick: 300, player_name: 'Scrub' })], pool, 'per_game')

    expect(ranked.find(r => r.player.player_name === 'Scrub')).toBeUndefined()
    expect(scored.valueRank).toBeGreaterThan(ranked.length)
    expect(scored.badge).not.toBe('INJ')
  })

  it('copies the Player Rankings number for everyone that page lists', () => {
    const star = makePlayer({ name: 'Star', pts: 40, gp: 70 })
    const pool = [star, ...fillerPool(350)]
    const weights = Object.fromEntries(DEFAULT_CATEGORIES.map(c => [c, 1])) as Record<RankingCategory, number>
    const ranked = computePlayerRankings(pool, {
      calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights,
    })
    const picks = ranked.slice(0, 5).map((r, i) => makePick({ pick: i + 1, player_name: r.player.player_name }))
    const scored = buildScoredPicks(picks, pool, 'per_game')

    scored.forEach((pick, i) => {
      expect(pick.valueRank).toBe(ranked.findIndex(r => r.player.player_name === pick.player_name) + 1)
      expect(pick.valueRank).toBe(i + 1)
    })
  })

  it('follows a reverse category the same way Player Rankings does', () => {
    const careful = makePlayer({ name: 'Careful', pts: 20, gp: 70 })
    const careless = makePlayer({ name: 'Careless', pts: 20, gp: 70 })
    careful.stats.stats = { TO: 1 }
    careless.stats.stats = { TO: 5 }
    const categories = [...DEFAULT_CATEGORIES, 'TO']
    const pool = [careful, careless]
    const picks = [
      makePick({ pick: 1, player_name: 'Careful' }),
      makePick({ pick: 2, player_name: 'Careless' }),
    ]
    const scored = buildScoredPicks(picks, pool, 'per_game', {
      categories,
      reverseCategories: new Set(['TO']),
    })

    expect(scored.find(p => p.player_name === 'Careful')!.valueRank).toBe(1)
    expect(scored.find(p => p.player_name === 'Careless')!.valueRank).toBe(2)
  })
})

describe('buildDraftBoard', () => {
  it('keeps teams that first pick after round one and multiple picks within one cell', () => {
    const picks = buildScoredPicks([
      makePick({ pick: 4, round: 2, team_id: 3, player_name: 'C' }),
      makePick({ pick: 2, round: 1, team_id: 1, player_name: 'B' }),
      makePick({ pick: 1, round: 1, team_id: 1, player_name: 'A' }),
    ], [], 'per_game')
    const board = buildDraftBoard(picks)
    expect(board.teams.map(t => t.team_id)).toEqual([1, 3])
    expect(board.rounds.map(r => r.number)).toEqual([1, 2])
    expect(board.rounds[0].picksByTeam.get(1)?.map(p => p.pick)).toEqual([1, 2])
    expect(board.rounds[0].picksByTeam.has(3)).toBe(false)
  })
})

describe.skip('buildTeamGrades', () => {
  it('grades absolutely on realized/expected value ratio', () => {
    // A team that beats its slots (valueRank < pick) clears 1.0 and earns an A;
    // a team that busts every slot falls well under 0.82 and earns an F. Grades
    // are absolute, so both can coexist without a forced distribution.
    const beat = [30, 40, 50].map((pick, i) => ({
      pick, round: 3, team_id: 1, team_name: 'Beat', player_name: `A${i}`, player_id: null,
      gp: 70, mpg: 30, totalZ: 1, valueRank: pick - 20, diff: 20, badge: 'Steal' as const,
    }))
    const missed = [30, 40, 50].map((pick, i) => ({
      pick, round: 3, team_id: 2, team_name: 'Missed', player_name: `B${i}`, player_id: null,
      gp: 70, mpg: 30, totalZ: -1, valueRank: pick + 120, diff: -120, badge: 'Bust' as const,
    }))
    const grades = buildTeamGrades([...beat, ...missed])

    const beatGrade = grades.find(g => g.team_name === 'Beat')!
    const missedGrade = grades.find(g => g.team_name === 'Missed')!
    expect(beatGrade.ratio).toBeGreaterThan(1)
    expect(beatGrade.grade).toBe('A')
    expect(missedGrade.ratio).toBeLessThan(0.82)
    expect(missedGrade.grade).toBe('F')
    expect(grades[0].team_name).toBe('Beat')
  })

  it('rewards the same raw diff more when it happens at an earlier pick', () => {
    const scoredPicks = [
      { pick: 50, round: 5, team_id: 1, team_name: 'Early', player_name: 'A', player_id: null, gp: 70, mpg: 30, totalZ: 0, valueRank: 100, diff: -50, badge: 'Bust' as const },
      { pick: 120, round: 10, team_id: 2, team_name: 'Late', player_name: 'B', player_id: null, gp: 70, mpg: 30, totalZ: 0, valueRank: 170, diff: -50, badge: 'Bust' as const },
    ]
    const grades = buildTeamGrades(scoredPicks)

    // Same raw -50 diff, but missing an early slot costs more value: the late
    // team's efficiency ratio is higher, so it ranks (and grades) above.
    const early = grades.find(g => g.team_name === 'Early')!
    const late = grades.find(g => g.team_name === 'Late')!
    expect(late.ratio).toBeGreaterThan(early.ratio)
    expect(grades[0].team_name).toBe('Late')
  })

  it('ignores INJ/DNP picks when grading', () => {
    const scoredPicks = [
      { pick: 10, round: 1, team_id: 1, team_name: 'T', player_name: 'Hit', player_id: null, gp: 70, mpg: 30, totalZ: 1, valueRank: 8, diff: 2, badge: 'Fair' as const },
      { pick: 20, round: 2, team_id: 1, team_name: 'T', player_name: 'Injured', player_id: null, gp: 3, mpg: 20, totalZ: 0, valueRank: null, diff: null, badge: 'INJ' as const },
    ]
    const [grade] = buildTeamGrades(scoredPicks)
    // Ratio is driven only by the one judged pick (10 -> #8), not the injury.
    const V = (r: number) => 1 / Math.pow(r + 5, 0.7)
    expect(grade.ratio).toBeCloseTo(V(8) / V(10), 5)
  })
})

describe('buildTeamDiffRanking', () => {
  it('excludes DNP picks from diff totals but lists them as unranked', () => {
    const scoredPicks = [
      { pick: 10, round: 1, team_id: 1, team_name: 'T', player_name: 'Ranked', player_id: null, gp: 70, mpg: 30, totalZ: 1, valueRank: 8, diff: 2, badge: 'Fair' as const },
      { pick: 11, round: 1, team_id: 1, team_name: 'T', player_name: 'Ghost', player_id: null, gp: 0, mpg: null, totalZ: null, valueRank: null, diff: null, badge: 'DNP' as const },
    ]
    const [team] = buildTeamDiffRanking(scoredPicks)
    expect(team.avgDiff).toBe(2)
    expect(team.n).toBe(1)
    expect(team.total).toBe(2)
    expect(team.unranked.map(u => u.player_name)).toEqual(['Ghost'])
  })

  it('limits each team to its first N picks when topN is set', () => {
    const pk = (pick: number, round: number, team_id: number, diff: number) => ({
      pick, round, team_id, team_name: `T${team_id}`, player_name: `P${pick}`, player_id: null, gp: 70, mpg: 30, totalZ: 1,
      valueRank: pick - diff, diff, badge: 'Fair' as const,
    })
    const scoredPicks = [pk(1, 1, 1, 4), pk(2, 1, 2, -2), pk(4, 2, 1, -20), pk(3, 2, 2, 10)]
    const all = buildTeamDiffRanking(scoredPicks)
    expect(all.map(t => t.team_id)).toEqual([2, 1])
    const top1 = buildTeamDiffRanking(scoredPicks, 1)
    expect(top1.map(t => [t.team_id, t.totalDiff, t.total])).toEqual([[1, 4, 1], [2, -2, 1]])
  })
})

describe('topSteals', () => {
  it('includes steals regardless of games played', () => {
    const scoredPicks = [
      { pick: 1, round: 1, team_id: 1, team_name: 'T', player_name: 'Low GP Steal', player_id: null, gp: 20, mpg: 30, totalZ: 1, valueRank: 1, diff: 50, badge: 'Steal' as const },
      { pick: 2, round: 1, team_id: 1, team_name: 'T', player_name: 'Qualified Steal', player_id: null, gp: 60, mpg: 30, totalZ: 1, valueRank: 2, diff: 40, badge: 'Steal' as const },
    ]
    const steals = topSteals(scoredPicks)

    expect(steals).toHaveLength(2)
    expect(steals[0].player_name).toBe('Low GP Steal')
  })

  it('weights a steal at an earlier pick above the same raw diff late', () => {
    const scoredPicks = [
      { pick: 100, round: 9, team_id: 1, team_name: 'T', player_name: 'Earlier Steal', player_id: null, gp: 60, mpg: 30, totalZ: 1, valueRank: 50, diff: 50, badge: 'Steal' as const },
      { pick: 170, round: 14, team_id: 1, team_name: 'T', player_name: 'Later Steal', player_id: null, gp: 60, mpg: 30, totalZ: 1, valueRank: 120, diff: 50, badge: 'Steal' as const },
    ]
    const steals = topSteals(scoredPicks)

    expect(steals[0].player_name).toBe('Earlier Steal')
  })
})

describe('topBusts', () => {
  it('excludes INJ and DNP entirely — an injury is not a bust', () => {
    const scoredPicks = [
      { pick: 5, round: 1, team_id: 1, team_name: 'T', player_name: 'Never Played', player_id: null, gp: 0, mpg: 0, totalZ: null, valueRank: null, diff: null, badge: 'DNP' as const },
      { pick: 10, round: 1, team_id: 1, team_name: 'T', player_name: 'Injured Early', player_id: null, gp: 3, mpg: 20, totalZ: 0.5, valueRank: null, diff: null, badge: 'INJ' as const },
      { pick: 6, round: 1, team_id: 1, team_name: 'T', player_name: 'Real Bust', player_id: null, gp: 70, mpg: 30, totalZ: -1, valueRank: 60, diff: -54, badge: 'Bust' as const },
    ]
    const busts = topBusts(scoredPicks)

    expect(busts.map(b => b.player_name)).toEqual(['Real Bust'])
  })

  it('weights a bust at an earlier pick worse than the same raw diff late', () => {
    const scoredPicks = [
      { pick: 50, round: 5, team_id: 1, team_name: 'T', player_name: 'Early Miss', player_id: null, gp: 70, mpg: 30, totalZ: -1, valueRank: 100, diff: -50, badge: 'Bust' as const },
      { pick: 120, round: 10, team_id: 1, team_name: 'T', player_name: 'Late Miss', player_id: null, gp: 70, mpg: 30, totalZ: -1, valueRank: 170, diff: -50, badge: 'Bust' as const },
    ]
    const busts = topBusts(scoredPicks)

    expect(busts[0].player_name).toBe('Early Miss')
  })
})
