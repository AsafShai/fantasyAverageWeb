import { describe, expect, it } from 'vitest'
import type { Player, Team } from '../../../../types/api'
import { DEFAULT_CATEGORIES } from '../../../../utils/playerRankings'
import { buildTradeRankingContext } from '../playerValues'
import { tradeSideCategoryZs } from '../tradeCategoryZ'
import {
  addExtraTeam,
  buildTeamLedgers,
  collectMoves,
  packTeamRows,
  removeExtraTeam,
  selectPlayer,
  type MultiDeal,
} from '../multiTeam'

const team = (id: number, name: string): Team => ({ team_id: id, team_name: name })
const player = (name: string, teamId: number, pts: number): Player => ({
  player_name: name,
  pro_team: 'X',
  positions: ['G'],
  team_id: teamId,
  status: 'ONTEAM',
  player_id: teamId * 100 + pts,
  stats: {
    pts: pts * 10, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 4 * 10, fga: 10 * 10, ftm: 0, fta: 0,
    fg_percentage: 0.4, ft_percentage: 0, three_pm: 0, minutes: 30 * 10, gp: 10,
    stats: { PTS: pts * 10, 'FG%': 0.4 },
  },
})

const empty = (over: Partial<MultiDeal> = {}): MultiDeal => ({
  teamA: team(1, 'Alpha'),
  teamB: team(2, 'Beta'),
  playersA: [],
  playersB: [],
  extraTeams: [],
  extraPlayers: {},
  destinations: {},
  ...over,
})

describe('multi-team trades', () => {
  it('adds a player with no destination while only two teams are in the deal', () => {
    const next = selectPlayer(empty(), 1, player('Ann', 1, 20))
    expect(next.playersA.map(item => item.player_name)).toEqual(['Ann'])
    expect(next.destinations).toEqual({})
  })

  it('does not add a player to a three-team deal until a destination is chosen', () => {
    const three = addExtraTeam(empty(), team(3, 'Gamma'))
    const skipped = selectPlayer(three, 1, player('Ann', 1, 20))
    expect(skipped.playersA).toEqual([])
    const sent = selectPlayer(three, 1, player('Ann', 1, 20), 3)
    expect(sent.playersA).toHaveLength(1)
    const sides = [
      { team: sent.teamA!, players: sent.playersA },
      { team: sent.teamB!, players: sent.playersB },
      { team: team(3, 'Gamma'), players: [] },
    ]
    const moves = collectMoves(sides, sent.destinations)
    expect(moves).toEqual([expect.objectContaining({ fromTeamId: 1, toTeamId: 3 })])
    const ledgers = buildTeamLedgers(sides, sent.destinations, undefined, 'averages')
    expect(ledgers.find(item => item.team.team_id === 1)?.leaving).toHaveLength(1)
    expect(ledgers.find(item => item.team.team_id === 3)?.getting).toHaveLength(1)
    expect(ledgers.find(item => item.team.team_id === 2)?.leaving).toHaveLength(0)
  })

  it('sends a player who was going to the removed team to the only team left', () => {
    let deal = addExtraTeam(empty(), team(3, 'Gamma'))
    deal = selectPlayer(deal, 1, player('Ann', 1, 20), 3)
    deal = removeExtraTeam(deal, 3)
    expect(deal.extraTeams).toEqual([])
    expect(deal.playersA).toHaveLength(1)
    const moves = collectMoves(
      [{ team: deal.teamA!, players: deal.playersA }, { team: deal.teamB!, players: deal.playersB }],
      deal.destinations,
    )
    expect(moves[0].toTeamId).toBe(2)
  })

  it('category net is the getting package z minus the leaving package z', () => {
    const pool = [player('Low', 9, 10), player('High', 8, 30)]
    const ranking = buildTradeRankingContext(pool, ['PTS'], new Set())
    const leaving = player('Out', 1, 10)
    const getting = player('In', 2, 30)
    const sides = [
      { team: team(1, 'Alpha'), players: [leaving] },
      { team: team(2, 'Beta'), players: [getting] },
    ]
    const destinations = { [`1:${leaving.player_id}`]: 2, [`2:${getting.player_id}`]: 1 }
    const [alpha] = buildTeamLedgers(sides, destinations, ranking, 'averages')
    const loss = tradeSideCategoryZs([leaving], ranking.referencePool, ranking.categories, ranking.reverseCategories, 'averages')
    const gain = tradeSideCategoryZs([getting], ranking.referencePool, ranking.categories, ranking.reverseCategories, 'averages')
    expect(alpha.categories[0].loss).toBeCloseTo(loss!['PTS'])
    expect(alpha.categories[0].gain).toBeCloseTo(gain!['PTS'])
    expect(alpha.categories[0].net).toBeCloseTo(gain!['PTS'] - loss!['PTS'])
    expect(alpha.netZ).toBeCloseTo(gain!['PTS'] - loss!['PTS'])
    expect(DEFAULT_CATEGORIES.length).toBeGreaterThan(0)
  })

  it('puts at most three team cards on a row, and never leaves one alone', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
    expect(packTeamRows(ids(3))).toEqual([[1, 2, 3]])
    expect(packTeamRows(ids(4))).toEqual([[1, 2], [3, 4]])
    expect(packTeamRows(ids(5))).toEqual([[1, 2, 3], [4, 5]])
    expect(packTeamRows(ids(7))).toEqual([[1, 2, 3], [4, 5], [6, 7]])
  })
})
