import { describe, expect, it } from 'vitest'
import { gameZ, slatePlayerValues } from '../../components/boxScores/slateValues'
import type { Player, PlayerGameLogGame, PlayerGameLogResponse } from '../../types/api'
import type { SlateLine } from '../../types/boxScore'
import { zByGame } from '../playerGameLog'

const CATS = ['PTS', 'REB', 'TO', 'FG%']

function seasonPlayer(i: number): Player {
  const gp = 10
  const fga = 8 + (i % 7)
  const fgm = 3 + (i % 5)
  const stats = { PTS: (8 + (i % 23)) * gp, REB: (2 + (i % 9)) * gp, TO: (1 + (i % 4)) * gp, 'FG%': fgm / fga }
  return {
    player_name: `s${i}`, pro_team: 'LAL', positions: ['G'], team_id: 0, status: 'FREEAGENT', player_id: 1000 + i,
    stats: {
      pts: stats.PTS, reb: stats.REB, ast: 0, stl: 0, blk: 0, fgm: fgm * gp, fga: fga * gp, ftm: 0, fta: 0,
      fg_percentage: fgm / fga, ft_percentage: 0, three_pm: 0, minutes: 30 * gp, gp, stats,
    },
  }
}
const season = Array.from({ length: 320 }, (_, i) => seasonPlayer(i))

function game(overrides: Partial<PlayerGameLogGame> = {}): PlayerGameLogGame {
  return {
    usg: null, fantasy: null, stats: {},
    game_id: '401', season: '2026-27', game_date: '2026-12-03', opponent: 'LAL', is_home: true, team_pts: 110, opp_pts: 100,
    minutes: 34, pts: 27, reb: 8, ast: 10, stl: 0, blk: 1, tov: 4, fg3m: 3, fg3a: 6, fgm: 6, fga: 11, ftm: 12, fta: 14,
    plus_minus: 5, ...overrides,
  }
}
const log = (games: PlayerGameLogGame[]): PlayerGameLogResponse =>
  ({ player_id: 7, current_season: '2026-27', games, categories: CATS, reverse_categories: ['TO'] })

const boxLine: SlateLine = {
  on_court: false, usg: '', oreb: '', dreb: '', pf: '', plus_minus: '',
  player_id: '7', name: 'Him', position: 'F', team_abbr: 'POR', team_logo: '', opponent_abbr: 'UTAH', is_home: true,
  game_id: '401', game_status: 'final', min: '34', pts: '', reb: '', ast: '', stl: '', blk: '', tov: '', fg: '', fg3: '', ft: '',
  stats: { MIN: 34, PTS: 27, REB: 8, TO: 4, FGM: 6, FGA: 11, 'FG%': 6 / 11 },
  fantasy_team: null, fantasy_team_name: null, lineup_slot: null, started: null,
}

describe('zByGame', () => {
  it('gives a game the Z the box score gives it', () => {
    const box = slatePlayerValues(
      { fantasy_players: {}, date: '2026-12-03', complete: true, games_counted: 1, categories: CATS, reverse_categories: ['TO'], players: [boxLine] },
      season,
    )[0].z
    const fromServerStats = zByGame(log([game({ stats: boxLine.stats })]), season).get('401')
    // An older server sends no per-game stats: the log's own columns stand in.
    const fromColumns = zByGame(log([game()]), season).get('401')
    expect(fromServerStats).toBeCloseTo(box)
    expect(fromColumns).toBeCloseTo(box)
    expect(box).toBeCloseTo(gameZ(boxLine.stats, season, CATS, ['TO'])!)
  })

  it('leaves out a game he did not play', () => {
    expect(zByGame(log([game({ minutes: 0 })]), season).size).toBe(0)
  })

  it('has no Z without the season list, or while fewer than two players have played', () => {
    expect(zByGame(log([game()]), undefined).size).toBe(0)
    expect(zByGame(log([game()]), season.slice(0, 1)).size).toBe(0)
    expect(zByGame(log([game()]), season.slice(0, 40)).size).toBe(1)
  })
})
