import { describe, expect, it } from 'vitest'
import type { Player, RosterDayPlayer } from '../../types/api'
import { seasonReferencePool } from '../playerRankings'
import { explainRosterDayTotals, rosterDayColumnZ, rosterDayLineStats, rosterDayPlayerZ, rosterDayTotalsAverageStats, rosterDayTotalsZ } from '../rosterDayZ'
import { starterTotals } from '../rosterDay'
import type { ZScoreSource } from '../../components/boxScores/ZScoreBreakdown'

const line = { minutes: 32, fgm: 10, fga: 18, ftm: 4, fta: 5, three_pm: 3, reb: 8, ast: 6, stl: 2, blk: 1, pts: 27, to: 2 }

const player = (over: Partial<RosterDayPlayer> = {}): RosterDayPlayer => ({
  player_id: 1, player_name: 'P', positions: ['PG'], pro_team: 'LAL', lineup_slot: 'PG',
  opponent: 'SAC', status: 'played', stats: line, added: false, dropped: false, ...over,
})

function seasonPlayer(name: string, pts: number): Player {
  const gp = 10
  return {
    player_name: name, pro_team: 'BOS', positions: ['G'], team_id: 1, status: 'FREEAGENT', player_id: null,
    stats: {
      pts: pts * gp, reb: 4 * gp, ast: 3 * gp, stl: gp, blk: gp, fgm: 5 * gp, fga: 10 * gp, ftm: 2 * gp, fta: 3 * gp,
      fg_percentage: 0.5, ft_percentage: 2 / 3, three_pm: gp, minutes: 30 * gp, gp,
    },
  }
}

const CATS = ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS']

function sourceOf(season: Player[]): ZScoreSource {
  return { pool: seasonReferencePool(season, CATS), categories: CATS, reverseCategories: [] }
}

describe('rosterDayZ', () => {
  it('keys a day line the way a box-score game is scored', () => {
    expect(rosterDayLineStats(line)).toMatchObject({ MIN: 32, PTS: 27, '3PM': 3, FGM: 10, FGA: 18, 'FG%': 10 / 18, TO: 2 })
  })

  it('scores a played line against the season pool, and skips DNP', () => {
    const season = [seasonPlayer('A', 20), seasonPlayer('B', 10)]
    const source = sourceOf(season)
    expect(rosterDayPlayerZ(player(), season, source)).toEqual(expect.any(Number))
    expect(rosterDayPlayerZ(player({ status: 'dnp', stats: null }), season, source)).toBeNull()
  })

  it('scores the combined starter line, and skips a day with no starter games', () => {
    const season = [seasonPlayer('A', 20), seasonPlayer('B', 10)]
    const source = sourceOf(season)
    const totals = starterTotals([player(), player({ player_id: 2, lineup_slot: 'BE' })])
    expect(totals.games).toBe(1)
    expect(rosterDayTotalsZ(totals, season, source)).toEqual(rosterDayPlayerZ(player(), season, source))
    expect(rosterDayTotalsZ({ ...totals, games: 0 }, season, source)).toBeNull()
  })

  it('compares starter totals with the league average times the starters who played', () => {
    const season = [seasonPlayer('A', 20), seasonPlayer('B', 10)]
    const source = sourceOf(season)
    const totals = starterTotals([player(), player({ player_id: 2, lineup_slot: 'SG' })])
    expect(totals.games).toBe(2)
    expect(totals.pts).toBe(54)
    expect(rosterDayTotalsAverageStats(totals).PTS).toBe(27)
    expect(rosterDayTotalsZ(totals, season, source)).toEqual(rosterDayPlayerZ(player(), season, source))
    const explanation = explainRosterDayTotals(totals, source)
    const pts = explanation?.categories.find(line => line.category === 'PTS')
    const fg = explanation?.categories.find(line => line.category === 'FG%')
    expect(pts?.playerValue).toBe(54)
    expect(pts?.poolMean).toBeCloseTo(30)
    expect(fg?.made).toBe(20)
    expect(fg?.attempts).toBe(36)
    expect(fg?.poolMean).toBeCloseTo(0.5)
  })

  it('gives a category z for heatmap columns and none for MIN', () => {
    const season = [seasonPlayer('A', 20), seasonPlayer('B', 10)]
    const source = sourceOf(season)
    expect(rosterDayColumnZ(player(), 0, source)).toBeUndefined()
    expect(rosterDayColumnZ(player(), 8, source)).toEqual(expect.any(Number))
  })
})
