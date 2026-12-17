import { describe, expect, it } from 'vitest'
import type { Player } from '../../../types/api'
import {
  categoriesLed,
  categoryLeader,
  leagueBaselines,
  leaguePlace,
  scorePlayers,
  summarizeRoster,
  topOfTeam,
} from '../rosterMath'

const CATS = ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS']

function player(id: number, teamId: number, perGame: { pts: number; ast: number; fgm: number; fga: number }, gp = 10): Player {
  return {
    player_id: id,
    player_name: `Player ${id}`,
    pro_team: 'BOS',
    positions: ['G'],
    team_id: teamId,
    status: teamId > 0 ? 'ONTEAM' : 'FREEAGENT',
    stats: {
      pts: perGame.pts * gp, reb: 5 * gp, ast: perGame.ast * gp, stl: gp, blk: gp,
      fgm: perGame.fgm * gp, fga: perGame.fga * gp, ftm: 4 * gp, fta: 5 * gp,
      fg_percentage: perGame.fgm / perGame.fga, ft_percentage: 0.8,
      three_pm: 2 * gp, minutes: 30 * gp, gp,
    },
  }
}

const PLAYERS = [
  player(1, 1, { pts: 30, ast: 9, fgm: 10, fga: 20 }),
  player(2, 1, { pts: 20, ast: 4, fgm: 8, fga: 16 }),
  player(3, 1, { pts: 8, ast: 1, fgm: 3, fga: 8 }),
  player(4, 2, { pts: 25, ast: 6, fgm: 9, fga: 20 }),
  player(5, 2, { pts: 12, ast: 3, fgm: 5, fga: 10 }),
  player(6, 2, { pts: 6, ast: 2, fgm: 2, fga: 6 }),
  player(7, 0, { pts: 15, ast: 5, fgm: 6, fga: 12 }),
]

describe('rosterMath', () => {
  const scored = scorePlayers(PLAYERS, CATS)

  it('ranks every player with a game, best first', () => {
    expect(scored).toHaveLength(7)
    expect(scored[0].player.player_id).toBe(1)
    expect(scored.map(s => s.rank)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('takes a team\'s best players only', () => {
    const top = topOfTeam(scored, 1, 2)
    expect(top.map(s => s.player.player_id)).toEqual([1, 2])
    expect(topOfTeam(scored, 0, 5)).toEqual([])
  })

  it('sums per-game numbers and weighs a percentage by attempts', () => {
    const summary = summarizeRoster(topOfTeam(scored, 1, 2), CATS)
    expect(summary.size).toBe(2)
    expect(summary.lines.PTS.value).toBeCloseTo(50)
    expect(summary.lines.AST.value).toBeCloseTo(13)
    expect(summary.lines['FG%'].value).toBeCloseTo(18 / 36)
    expect(summary.totalZ).toBeCloseTo(scored[0].totalZ + topOfTeam(scored, 1, 2)[1].totalZ)
  })

  it('per player: the average man, the same percentage', () => {
    const summary = summarizeRoster(topOfTeam(scored, 1, 2), CATS, 'per_player')
    expect(summary.lines.PTS.value).toBeCloseTo(25)
    expect(summary.lines['FG%'].value).toBeCloseTo(0.5)
  })

  it('places a roster in the league without its own team', () => {
    const baselines = leagueBaselines(scored, [1, 2], 2, CATS)
    const mine = summarizeRoster(topOfTeam(scored, 1, 2), CATS)
    expect(leaguePlace(mine, baselines, 'PTS', 1)).toEqual({ rank: 1, of: 2 })
    const weak = summarizeRoster(scored.filter(s => [3, 6].includes(s.player.player_id!)), CATS)
    expect(leaguePlace(weak, baselines, 'PTS', null)).toEqual({ rank: 3, of: 3 })
  })

  it('names the leader of a category, nobody on a tie', () => {
    const a = summarizeRoster(topOfTeam(scored, 1, 2), CATS)
    const b = summarizeRoster(topOfTeam(scored, 2, 2), CATS)
    expect(categoryLeader([a, b], 'PTS')).toBe(0)
    expect(categoryLeader([a, a], 'PTS')).toBeNull()
    expect(categoryLeader([a], 'PTS')).toBeNull()
    const led = categoriesLed([a, b], CATS)
    expect(led[0]).toBeGreaterThan(led[1])
  })
})
