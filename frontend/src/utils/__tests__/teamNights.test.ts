import { describe, expect, it } from 'vitest'
import type { ScheduleResponse } from '../../types/api'
import { gameOn, nbaGames, nextGameAfter, nightLabel, rosterNightCount, slateVolume, stripMonths, versus } from '../teamNights'

const team = (abbreviation: string, ...games: [date: string, opponent: string, home: boolean][]) => ({
  abbreviation, games: games.map(([date, opponent_abbreviation, is_home]) => ({ date, opponent_abbreviation, is_home })),
})
const games = nbaGames({
  teams: [
    team('LAL', ['2026-12-30', 'BOS', true], ['2026-12-31', 'NYK', false]),
    team('MIA', ['2026-12-30', 'CHI', false], ['2027-01-02', 'CHI', true]),
  ],
} as unknown as ScheduleResponse)

describe('teamNights', () => {
  it('knows who a team meets, and where', () => {
    expect(versus(gameOn(games, 'LAL', '2026-12-30')!)).toBe('vs BOS')
    expect(versus(gameOn(games, 'LAL', '2026-12-31')!)).toBe('@ NYK')
    expect(gameOn(games, 'LAL', '2027-01-01')).toBeUndefined()
    expect(nextGameAfter(games, 'MIA', '2026-12-30')).toEqual({ opponent: 'CHI', home: true, date: '2027-01-02' })
    expect(nextGameAfter(games, 'MIA', '2027-01-02')).toBeNull()
  })

  it('counts the players with a game and those on a back-to-back', () => {
    expect(rosterNightCount(['LAL', 'LAL', 'MIA', 'FA'], games, '2026-12-30')).toEqual({ play: 3, b2b: 2 })
    expect(rosterNightCount(['LAL', 'MIA'], games, '2027-01-02')).toEqual({ play: 1, b2b: 0 })
  })

  it('puts every night of the season in its month', () => {
    const months = stripMonths('2026-12-30', '2027-01-02', '2026-12-31', date => (date === '2026-12-30' ? { play: 3, b2b: 2 } : null))
    expect(months.map(m => [m.label, m.name, m.nights.map(n => n.day)])).toEqual([
      ['Dec', 'December 2026', ['30', '31']], ['Jan', 'January 2027', ['1', '2']],
    ])
    expect(nightLabel(months[0].nights[0])).toBe('Wednesday, December 30: 3 players have a game, 2 on a back-to-back')
    expect(nightLabel(months[0].nights[1])).toBe('Today, Thursday, December 31')
    expect(nightLabel({ ...months[1].nights[0], count: { play: 0, b2b: 0 } })).toBe('Friday, January 1: no player has a game')
  })

  it('reads a slate as the Schedule page does', () => {
    expect([0, 1, 5, 6, 9, 10, 15].map(slateVolume)).toEqual(['none', 'low', 'low', 'normal', 'normal', 'high', 'high'])
  })
})
