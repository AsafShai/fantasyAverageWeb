import { describe, expect, it } from 'vitest'
import { gameZ, slatePlayerValues } from '../slateValues'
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
    const out = slatePlayerValues(slate([line('a', { MIN: 20, PTS: 10 }), line('b', { MIN: 30, PTS: 30 })]), [])
    expect(out.map(p => [p.player_id, p.z])).toEqual([['b', 1], ['a', -1]])
  })

  it('scores a 0-minute line against the pool without joining it', () => {
    const played = [line('a', { MIN: 20, PTS: 10 }), line('b', { MIN: 30, PTS: 30 })]
    const out = slatePlayerValues(slate([...played, line('c', { MIN: 0, PTS: 0 })]), [])
    expect(out.find(p => p.player_id === 'b')!.z).toBe(1)
    expect(out.find(p => p.player_id === 'c')!.z).toBe(-2)   // (0 - 20) / 10
  })

  it('negates reverse categories and weights FG% by attempts', () => {
    const careful = line('a', { MIN: 30, TO: 0, 'FG%': 0.5, FGM: 10, FGA: 20 })
    const sloppy = line('b', { MIN: 30, TO: 6, 'FG%': 0.2, FGM: 2, FGA: 10 })
    const out = slatePlayerValues(slate([sloppy, careful], ['TO', 'FG%'], ['TO']), [])
    expect(out[0].player_id).toBe('a')
    expect(out[0].z).toBeCloseTo(1)
  })

  const seasonPlayer = (name: string, pts: number, gp = 10): Player => ({
    player_name: name, pro_team: 'LAL', positions: ['G'], team_id: 0, status: 'FREEAGENT',
    stats: { pts: pts * gp, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, fg_percentage: 0, ft_percentage: 0, three_pm: 0, minutes: 30 * gp, gp, stats: { PTS: pts * gp } },
  })
  // A season pool: half at 10 points a game, half at 20, so mean 15 and spread 5.
  const fullSeason = (count = 300) => Array.from({ length: count }, (_, i) => seasonPlayer(`s${i}`, i % 2 ? 20 : 10))

  it('measures a night against the season pool, whoever else played that night', () => {
    const season = fullSeason()
    const night = slate([line('a', { MIN: 20, PTS: 10 }), line('b', { MIN: 30, PTS: 30 })])
    expect(slatePlayerValues(night, season).map(p => [p.player_id, p.z])).toEqual([['b', 3], ['a', -1]])
    expect(slatePlayerValues(slate([line('b', { MIN: 30, PTS: 30 })]), season)[0].z).toBe(3)
    expect(gameZ({ MIN: 30, PTS: 30 }, season, ['PTS'], [])).toBe(3)
  })

  it('ignores players who have not played when it builds the season pool', () => {
    const season = [...fullSeason(), ...Array.from({ length: 200 }, (_, i) => seasonPlayer(`idle${i}`, 0, 0))]
    expect(gameZ({ MIN: 30, PTS: 30 }, season, ['PTS'], [])).toBe(3)
  })

  it('uses the season pool from the first nights, however few have played', () => {
    const early = fullSeason(40)
    const night = slate([line('a', { MIN: 20, PTS: 10 }), line('b', { MIN: 30, PTS: 30 })])
    expect(slatePlayerValues(night, early).map(p => [p.player_id, p.z])).toEqual([['b', 3], ['a', -1]])
  })

  it('falls back to the night\'s own players while fewer than two have played', () => {
    const opening = [seasonPlayer('only', 20), seasonPlayer('idle', 0, 0)]
    const night = slate([line('a', { MIN: 20, PTS: 10 }), line('b', { MIN: 30, PTS: 30 })])
    expect(slatePlayerValues(night, opening).map(p => [p.player_id, p.z])).toEqual([['b', 1], ['a', -1]])
    expect(gameZ({ MIN: 30, PTS: 30 }, opening, ['PTS'], [])).toBeNull()
  })
})
