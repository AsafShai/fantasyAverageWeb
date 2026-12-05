import { describe, expect, it } from 'vitest'
import { slatePlayerValues } from '../slateValues'
import type { SlateLine, SlateValues } from '../../../types/boxScore'
import type { Player } from '../../../types/api'

function line(id: string, stats: Record<string, number>): SlateLine {
  return {
    player_id: id, name: `P${id}`, position: 'G', team_abbr: 'LAL', team_logo: '', opponent_abbr: 'UTAH',
    is_home: false, game_id: '1', game_status: 'final', min: String(stats.MIN), pts: '', reb: '', ast: '',
    stl: '', blk: '', tov: '', fg: '', fg3: '', ft: '', stats, fantasy_team: null, fantasy_team_name: null,
    lineup_slot: null, started: null,
  }
}

function slate(players: SlateLine[], categories = ['PTS'], reverse: string[] = []): SlateValues {
  return { date: '2026-10-25', complete: true, games_counted: 1, categories, reverse_categories: reverse, players }
}

describe('slatePlayerValues', () => {
  it('gives the Player Rankings value of the night, highest first', () => {
    const out = slatePlayerValues(slate([line('a', { MIN: 20, PTS: 10 }), line('b', { MIN: 30, PTS: 30 })]))
    expect(out.map(p => [p.player_id, p.z])).toEqual([['b', 1], ['a', -1]])
  })

  it('scores a 0-minute line against the pool without joining it', () => {
    const played = [line('a', { MIN: 20, PTS: 10 }), line('b', { MIN: 30, PTS: 30 })]
    const out = slatePlayerValues(slate([...played, line('c', { MIN: 0, PTS: 0 })]))
    expect(out.find(p => p.player_id === 'b')!.z).toBe(1)
    expect(out.find(p => p.player_id === 'c')!.z).toBe(-2)   // (0 - 20) / 10
  })

  it('negates reverse categories and weights FG% by attempts', () => {
    const careful = line('a', { MIN: 30, TO: 0, 'FG%': 0.5, FGM: 10, FGA: 20 })
    const sloppy = line('b', { MIN: 30, TO: 6, 'FG%': 0.2, FGM: 2, FGA: 10 })
    const out = slatePlayerValues(slate([sloppy, careful], ['TO', 'FG%'], ['TO']))
    expect(out[0].player_id).toBe('a')
    expect(out[0].z).toBeCloseTo(1)
  })

  it('measures a night against the season pool when the season list is given', () => {
    const seasonPlayer = (name: string, pts: number): Player => ({
      player_name: name, pro_team: 'LAL', positions: ['G'], team_id: 0, status: 'FREEAGENT',
      stats: { pts: pts * 10, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, fg_percentage: 0, ft_percentage: 0, three_pm: 0, minutes: 300, gp: 10, stats: { PTS: pts * 10 } },
    })
    // Season pool: 10 and 20 points a game, so mean 15 and spread 5.
    const season = [seasonPlayer('x', 10), seasonPlayer('y', 20)]
    const night = slate([line('a', { MIN: 20, PTS: 10 }), line('b', { MIN: 30, PTS: 30 })])
    const out = slatePlayerValues(night, season)
    // 30 points is 3 spreads over the season's mean, whoever else played that night.
    expect(out.map(p => [p.player_id, p.z])).toEqual([['b', 3], ['a', -1]])
    const alone = slatePlayerValues(slate([line('b', { MIN: 30, PTS: 30 })]), season)
    expect(alone[0].z).toBe(3)
  })
})
