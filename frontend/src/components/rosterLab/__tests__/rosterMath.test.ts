import { describe, expect, it } from 'vitest'
import type { Player } from '../../../types/api'
import { groupValue, resolveSide, resolveTrade, scorePlayers, tradeEffect } from '../rosterMath'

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
  const ids = (list: { player: Player }[]) => list.map(s => s.player.player_id).sort()

  it('ranks every player with a game, best first', () => {
    expect(scored).toHaveLength(7)
    expect(scored[0].player.player_id).toBe(1)
    expect(scored.map(s => s.rank)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('lists a team\'s whole roster, all counted', () => {
    const side = resolveSide({ teamId: 1, off: [], added: [] }, scored)
    expect(ids(side.listed)).toEqual([1, 2, 3])
    expect(side.counted).toHaveLength(3)
    expect(side.changed).toBe(false)
  })

  it('leaves out unticked players and takes in added ones', () => {
    const side = resolveSide({ teamId: 1, off: ['id:3'], added: ['id:7', 'id:1', 'id:999'] }, scored)
    expect(ids(side.listed)).toEqual([1, 2, 3, 7])
    expect(ids(side.counted)).toEqual([1, 2, 7])
    expect([...side.addedKeys]).toEqual(['id:7'])
    expect(side.changed).toBe(true)
  })

  it('a side with no team holds only the added players', () => {
    const side = resolveSide({ teamId: null, off: [], added: ['id:7', 'id:4'] }, scored)
    expect(ids(side.counted)).toEqual([4, 7])
  })

  it('adds up counting stats and pools shooting', () => {
    const team = resolveSide({ teamId: 1, off: [], added: [] }, scored).counted
    expect(groupValue(team, 'PTS')).toBeCloseTo(58)
    expect(groupValue(team, 'FG%')).toBeCloseTo(21 / 44)
    expect(groupValue([], 'PTS')).toBe(0)
  })

  const roster = resolveSide({ teamId: 1, off: [], added: [] }, scored).counted

  it('a trade takes my players out and brings the others in', () => {
    const trade = resolveTrade(roster, { give: ['id:3', 'id:4'], get: ['id:4', 'id:1', 'id:999'] }, scored)
    expect(ids(trade.out)).toEqual([3])
    expect(ids(trade.in)).toEqual([4])
    expect(ids(trade.after)).toEqual([1, 2, 4])
  })

  it('a benched player can step in after the trade, and a player I get can sit', () => {
    const side = resolveSide({ teamId: 1, off: ['id:2'], added: [] }, scored)
    const plain = resolveTrade(side.counted, { give: ['id:3'], get: ['id:4'] }, scored, side.listed)
    expect(ids(plain.after)).toEqual([1, 4])
    expect(plain.held.map(h => [h.player.player.player_id, h.joins, h.counted])).toEqual([[4, true, true], [1, false, true], [2, false, false]])

    const chosen = resolveTrade(side.counted, { give: ['id:3'], get: ['id:4'], afterOn: ['id:2'], afterOff: ['id:4', 'id:1'] }, scored, side.listed)
    expect(ids(chosen.after)).toEqual([2])
    expect(ids(chosen.in)).toEqual([4])
  })

  it('shows what the trade does per category, per player', () => {
    const trade = resolveTrade(roster, { give: ['id:3'], get: ['id:4'] }, scored)
    const rows = tradeEffect(roster, trade, CATS)
    const pts = rows.find(r => r.cat === 'PTS')!
    expect(pts.before).toBeCloseTo(58 / 3)
    expect(pts.after).toBeCloseTo(75 / 3)
    expect(pts.change).toBe(1)
    expect(pts.delta).toBeCloseTo(17 / 3)
    expect(rows.find(r => r.cat === 'REB')!.change).toBe(0)
  })

  it('totals add the roster up instead of averaging it', () => {
    const trade = resolveTrade(roster, { give: ['id:3'], get: ['id:4'] }, scored)
    const rows = tradeEffect(roster, trade, CATS, new Set(), 'total')
    const pts = rows.find(r => r.cat === 'PTS')!
    expect(pts.before).toBeCloseTo(58)
    expect(pts.after).toBeCloseTo(75)
    expect(pts.delta).toBeCloseTo(17)
    const fg = (mode: 'average' | 'total') => tradeEffect(roster, trade, CATS, new Set(), mode).find(r => r.cat === 'FG%')!
    expect(fg('total').after).toBeCloseTo(fg('average').after)
  })

  it('a two-for-one can raise the total and lower the average', () => {
    const trade = resolveTrade(roster, { give: ['id:1'], get: ['id:4', 'id:6'] }, scored)
    const pts = (mode: 'average' | 'total') => tradeEffect(roster, trade, ['PTS'], new Set(), mode)[0]
    expect(pts('total').change).toBe(1)
    expect(pts('average').change).toBe(-1)
  })

  it('a category that drops is marked worse', () => {
    const trade = resolveTrade(roster, { give: ['id:1'], get: ['id:6'] }, scored)
    expect(tradeEffect(roster, trade, CATS).find(r => r.cat === 'PTS')!.change).toBe(-1)
  })

  it('a lower number is better in a reverse category', () => {
    const trade = resolveTrade(roster, { give: ['id:1'], get: ['id:6'] }, scored)
    const pts = tradeEffect(roster, trade, ['PTS'], new Set(['PTS']))[0]
    expect(pts.change).toBe(1)
  })

  it('no trade changes nothing', () => {
    const trade = resolveTrade(roster, { give: [], get: [] }, scored)
    expect(tradeEffect(roster, trade, CATS).every(r => r.change === 0)).toBe(true)
  })
})
