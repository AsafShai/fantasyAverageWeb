import { describe, expect, it } from 'vitest'
import type { Player } from '../../../types/api'
import type { ScoredPlayer } from '../../../components/rosterLab/rosterMath'
import type { RankingCategory } from '../../../utils/playerRankings'
import { EMPTY_DEAL, type Deal } from '../dealModel'
import { NO_COUNTS, playedInPeriod, teamImpact } from '../analysis'

const CATS = ['PTS', 'REB'] as RankingCategory[]

let nextId = 500
function scored(name: string, teamId: number, pts: number, gp: number): ScoredPlayer {
  const player = {
    player_id: ++nextId, player_name: name, pro_team: 'BOS', positions: ['SF'], team_id: teamId, status: 'ONTEAM', has_data: true,
    stats: { pts: pts * gp, reb: 5 * gp, ast: 3 * gp, stl: gp, blk: gp, three_pm: gp, fgm: 7 * gp, fga: 15 * gp, ftm: 3 * gp, fta: 4 * gp, fg_percentage: 7 / 15, ft_percentage: 0.75, minutes: 30 * gp, gp },
  } as unknown as Player
  return { key: `id:${player.player_id}`, player, rank: 1, totalZ: 0, zScores: { PTS: 0, REB: 0 } as Record<RankingCategory, number> }
}

describe('teamImpact with a player who has no game in the period', () => {
  const scorer = scored('Scorer', 1, 20, 10)
  const role = scored('Role player', 1, 10, 10)
  const hurt = scored('Hurt star', 1, 0, 0)
  const all = [scorer, role, hurt]
  const byKey = new Map(all.map(s => [s.key, s]))
  const run = (deal: Deal) => teamImpact({
    teamId: 1, deal, scored: all, byKey, counts: NO_COUNTS, categories: CATS, reverseCategories: new Set(),
    weights: {}, mode: 'average', totalZ: s => s.totalZ,
  })

  it('reads a player with no game as not played', () => {
    expect(playedInPeriod(scorer)).toBe(true)
    expect(playedInPeriod(hurt)).toBe(false)
  })

  it('keeps him on the roster but out of the averages', () => {
    const impact = run(EMPTY_DEAL)
    expect(impact.roster).toHaveLength(3)
    expect(impact.before.map(s => s.player.player_name)).toEqual(['Scorer', 'Role player'])
    expect(impact.rows.find(r => r.cat === 'PTS')!.before).toBeCloseTo(15)
  })

  it('lets him be traded away without changing the averages', () => {
    const deal: Deal = { ...EMPTY_DEAL, teams: [1, 2], moves: [{ key: hurt.key, from: 1, to: 2 }] }
    const impact = run(deal)
    expect(impact.sizeBefore).toBe(3)
    expect(impact.sizeAfter).toBe(2)
    expect(impact.rows.find(r => r.cat === 'PTS')!.change).toBe(0)
  })
})
