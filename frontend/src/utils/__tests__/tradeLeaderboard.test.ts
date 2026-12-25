import { describe, expect, it } from 'vitest'
import type { PlayerStint, Trade } from '../../types/activity'
import { rankTradedPlayers } from '../tradeLeaderboard'

const player = (id: number, name: string, team: number): PlayerStint => ({
  value: null,
  player_id: id, name, team_id: team, start: '2026-12-01', end: '2026-12-01', days: 0,
  games_played: 0, team_games: 0, totals: {}, exit: 'traded', exit_trade_id: null, picked_up_after: null,
})

const deal = (id: string, date: string, sides: Trade['sides'], accepted_at: string | null = null): Trade => ({
  id, date, accepted_at, sides,
  released_for_trade: [{ player_id: 8, name: 'Dropped Player' }],
  open_roster_spot: { team_id: 1, added_on: date, stint: player(9, 'Pickup', 1) },
})

describe('trade leaderboard', () => {
  it('counts completed trades once per player and excludes incidental players', () => {
    const first = deal('first', '2026-11-03', [
      { team_id: 1, received: [player(1, 'Repeat Player', 1), player(1, 'Repeat Player', 1)] },
      { team_id: 2, received: [player(2, 'Other Player', 2)] },
    ])
    const second = deal('second', '2026-12-01', [
      { team_id: 2, received: [player(1, 'Repeat Player', 2)] },
      { team_id: 3, received: [player(3, 'New Player', 3)] },
      { team_id: 1, received: [] },
    ])

    const ranked = rankTradedPlayers([first, second, first])
    expect(ranked.map(entry => entry.player.name)).toEqual(['Repeat Player', 'New Player', 'Other Player'])
    expect(ranked[0].trades).toEqual([
      { id: 'second', date: '2026-12-01', receivedBy: 2, sentBy: null },
      { id: 'first', date: '2026-11-03', receivedBy: 1, sentBy: 2 },
    ])
    expect(ranked.slice(1).map(entry => entry.trades.length)).toEqual([1, 1])
  })

  it('breaks count ties using the most recent deal, then player name', () => {
    const date = '2026-12-01'
    const early = deal('early', date, [
      { team_id: 1, received: [player(4, 'Earlier Trade', 1)] },
    ], `${date}T12:00:00Z`)
    const late = deal('late', date, [
      { team_id: 2, received: [player(3, 'Zed Player', 2), player(1, 'Alpha Player', 2)] },
    ], `${date}T17:00:00Z`)

    expect(rankTradedPlayers([early, late]).map(entry => entry.player.name)).toEqual([
      'Alpha Player', 'Zed Player', 'Earlier Trade',
    ])
    expect(rankTradedPlayers([])).toEqual([])
  })
})
