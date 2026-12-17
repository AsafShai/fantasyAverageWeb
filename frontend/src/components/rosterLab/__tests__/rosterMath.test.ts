import { describe, expect, it } from 'vitest'
import type { Player } from '../../../types/api'
import {
  biggestMoves,
  categoriesLed,
  categoryLeader,
  leagueBaselines,
  leaguePlace,
  leagueSpread,
  rosterImpact,
  scorePlayers,
  summarizeRoster,
  topOfTeam,
} from '../rosterMath'
import { addPlayerAcross, baselinePlayers, movePlayer, presetRosters, resolveRoster, type RosterDef } from '../rosterState'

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

  it('weights the overall Z: a punted category stops counting', () => {
    const even = scorePlayers(PLAYERS, CATS)
    const noPts = scorePlayers(PLAYERS, CATS, new Set(), { PTS: 0 })
    const of = (list: typeof even, id: number) => list.find(s => s.player.player_id === id)!
    expect(of(noPts, 1).zScores.PTS).toBeCloseTo(of(even, 1).zScores.PTS)
    expect(of(noPts, 1).totalZ).toBeCloseTo(of(even, 1).totalZ - of(even, 1).zScores.PTS / CATS.length)
    const doubled = scorePlayers(PLAYERS, CATS, new Set(), { PTS: 2 })
    expect(of(doubled, 1).totalZ).toBeCloseTo(of(even, 1).totalZ + of(even, 1).zScores.PTS / CATS.length)
  })

  it('measures what a change does, in league spreads, best move first', () => {
    const baselines = leagueBaselines(scored, [1, 2], 2, CATS)
    const spread = leagueSpread(baselines, CATS)
    // Teams score 50 and 37 points: half the gap either side of the mean.
    expect(spread.PTS).toBeCloseTo(6.5)
    const before = summarizeRoster(topOfTeam(scored, 1, 2), CATS)
    const after = summarizeRoster([...topOfTeam(scored, 1, 2), scored.find(s => s.player.player_id === 7)!], CATS)
    const impact = rosterImpact(before, after, CATS, spread)
    const pts = impact.moves.find(m => m.cat === 'PTS')!
    expect(pts.delta).toBeCloseTo(15)
    expect(pts.score).toBeCloseTo(15 / 6.5)
    expect(impact.totalZ).toBeCloseTo(after.totalZ - before.totalZ)
    const top = biggestMoves(impact, 2)
    expect(top).toHaveLength(2)
    expect(Math.abs(top[0].score)).toBeGreaterThanOrEqual(Math.abs(top[1].score))
    // Nothing changed: nothing worth naming.
    expect(biggestMoves(rosterImpact(before, before, CATS, spread))).toEqual([])
  })

  it('a reverse category improves when its number falls', () => {
    const before = summarizeRoster(topOfTeam(scored, 1, 2), CATS)
    const after = summarizeRoster(topOfTeam(scored, 1, 1), CATS)
    const impact = rosterImpact(before, after, CATS, { ...Object.fromEntries(CATS.map(c => [c, 1])) }, new Set(['PTS']))
    expect(impact.moves.find(m => m.cat === 'PTS')!.score).toBeCloseTo(20)
    expect(impact.moves.find(m => m.cat === 'AST')!.score).toBeCloseTo(-4)
  })
})

describe('rosterState', () => {
  const scored = scorePlayers(PLAYERS, CATS)
  const byId = (id: number) => scored.find(s => s.player.player_id === id)!
  const mine: RosterDef = { id: 'a', teamId: 1, members: null }
  const rival: RosterDef = { id: 'b', teamId: 2, members: null }
  const resolver = (list: RosterDef[]) => (id: string) => resolveRoster(list.find(d => d.id === id)!, scored, 2)
  const ids = (def: RosterDef) => resolveRoster(def, scored, 2).players.map(p => p.player.player_id)

  it('measures an edited roster against its team, a free roster against nothing', () => {
    expect(baselinePlayers(mine, scored, 2)!.map(p => p.player.player_id)).toEqual([1, 2])
    expect(baselinePlayers({ id: 'c', teamId: null, members: [] }, scored, 2)).toBeNull()
  })

  it('adding a rival\'s player takes him off the rival\'s roster', () => {
    const list = [mine, rival]
    const next = addPlayerAcross(list, resolver(list), 'a', byId(4))
    expect(ids(next[0])).toEqual([1, 4, 2])
    expect(ids(next[1])).toEqual([5])
  })

  it('leaves a roster of the same team, and a roster with no team, alone', () => {
    const twin: RosterDef = { id: 'c', teamId: 1, members: null }
    const free: RosterDef = { id: 'd', teamId: null, members: [{ key: 'id:7', name: 'Player 7' }] }
    const list = [mine, twin, free]
    const next = addPlayerAcross(list, resolver(list), 'a', byId(7))
    expect(ids(next[0])).toEqual([1, 2, 7])
    expect(next[1]).toBe(twin)
    expect(next[2]).toBe(free)
  })

  it('swaps a player for another in one step', () => {
    const list = [mine]
    const next = addPlayerAcross(list, resolver(list), 'a', byId(7), 'id:2')
    expect(ids(next[0])).toEqual([1, 7])
  })

  it('sends a player from one roster to the other', () => {
    const list = [mine, rival]
    const next = movePlayer(list, resolver(list), 'a', 'b', byId(2))
    expect(ids(next[0])).toEqual([1])
    expect(ids(next[1])).toEqual([4, 2, 5])
  })

  it('builds the ready-made analyses', () => {
    expect(presetRosters('solo', 1).map(d => [d.teamId, d.members])).toEqual([[1, null]])
    expect(presetRosters('versus', 1, 2).map(d => d.teamId)).toEqual([1, 2])
    const options = presetRosters('options', 1)
    expect(options.map(d => [d.teamId, d.name])).toEqual([[1, 'Option 1'], [1, 'Option 2']])
    expect(options[0].id).not.toBe(options[1].id)
    expect(presetRosters('solo', null)[0].members).toEqual([])
  })
})
