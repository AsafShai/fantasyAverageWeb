import { describe, expect, it } from 'vitest'
import type { PendingTrade, Trade } from '../../../types/activity'
import { teamCompletedTrades, teamHasTrades, teamPendingTrades, tradeForTeam } from '../teamTradeList'

function trade(id: string, date: string, sides: { team_id: number; names: string[] }[]): Trade {
  return {
    id,
    date,
    accepted_at: null,
    released_for_trade: [],
    open_roster_spot: null,
    sides: sides.map(side => ({
      team_id: side.team_id,
      received: side.names.map((name, i) => ({
        player_id: side.team_id * 100 + i,
        name,
        team_id: side.team_id,
        start: date,
        end: date,
        days: 1,
        games_played: 1,
        team_games: 1,
        totals: {},
        exit: 'on_roster' as const,
        exit_trade_id: null,
        picked_up_after: null,
        value: null,
      })),
    })),
  }
}

describe('tradeForTeam', () => {
  const sides = [
    { team_id: 10, received: [{ player_id: 1, name: 'Julius Randle' }] },
    { team_id: 5, received: [{ player_id: 2, name: 'Jeremiah Fears' }, { player_id: 3, name: 'Grayson Allen' }] },
  ]

  it('lists who this team got and who it sent', () => {
    expect(tradeForTeam(sides, 10)).toEqual({
      got: [{ player_id: 1, name: 'Julius Randle' }],
      sent: [
        { player_id: 2, name: 'Jeremiah Fears' },
        { player_id: 3, name: 'Grayson Allen' },
      ],
      partnerIds: [5],
    })
  })

  it('returns null when the team is not in the trade', () => {
    expect(tradeForTeam(sides, 8)).toBeNull()
  })
})

describe('team trade lists', () => {
  const older = trade('old', '2026-10-01', [
    { team_id: 10, names: ['A'] },
    { team_id: 4, names: ['B'] },
  ])
  const newer = trade('new', '2026-11-02', [
    { team_id: 5, names: ['C'] },
    { team_id: 8, names: ['D'] },
  ])
  const pending = {
    id: 'p',
    proposed_by: 10,
    proposed_at: null,
    accepted_at: null,
    processes_at: null,
    approvals: 0,
    vetoes: 0,
    sides: [
      { team_id: 10, received: [{ player_id: 1, name: 'Julius Randle' }] },
      { team_id: 5, received: [] },
    ],
  } satisfies PendingTrade

  it('keeps completed trades for this team, newest first', () => {
    expect(teamCompletedTrades([older, newer], 10).map(item => item.id)).toEqual(['old'])
    expect(teamCompletedTrades([older, newer, { ...older, id: 'mid', date: '2026-10-20' }], 10).map(item => item.id)).toEqual(['mid', 'old'])
  })

  it('keeps pending trades that include this team', () => {
    expect(teamPendingTrades([pending], 10).map(item => item.id)).toEqual(['p'])
    expect(teamPendingTrades([pending], 8)).toEqual([])
  })

  it('is false only when the team has no completed or pending trades', () => {
    expect(teamHasTrades([newer], [pending], 3)).toBe(false)
    expect(teamHasTrades([newer], [pending], 8)).toBe(true)
    expect(teamHasTrades([newer], [], 10)).toBe(false)
    expect(teamHasTrades([], [pending], 10)).toBe(true)
  })
})
