import { describe, expect, it } from 'vitest'
import type { PendingTrade } from '../../../../types/activity'
import type { Player } from '../../../../types/api'
import { pendingIncomingByTeam, rosterWithPending } from '../pendingIncoming'

function player(name: string, id: number, teamId = 1): Player {
  return {
    player_name: name,
    player_id: id,
    pro_team: 'LAL',
    positions: ['SG'],
    team_id: teamId,
    status: 'ONTEAM',
    stats: {
      pts: 20, reb: 5, ast: 4, stl: 1, blk: 0.5, three_pm: 2,
      fg_percentage: 0.45, ft_percentage: 0.8, fgm: 8, fga: 16, ftm: 4, fta: 5,
      minutes: 30, gp: 10,
    },
  }
}

function trade(receivedBy: number, received: { player_id: number; name: string }[]): PendingTrade {
  return {
    id: `t-${receivedBy}-${received[0]?.player_id ?? 0}`,
    proposed_by: receivedBy,
    proposed_at: null,
    accepted_at: null,
    processes_at: null,
    approvals: 0,
    vetoes: 0,
    sides: [
      { team_id: receivedBy, received },
      { team_id: receivedBy === 1 ? 2 : 1, received: [] },
    ],
  }
}

describe('pendingIncomingByTeam', () => {
  it('gives each team the players that side is about to receive', () => {
    const gordon = player('Eric Gordon', 10, 2)
    const pritchard = player('Payton Pritchard', 11, 1)
    const incoming = pendingIncomingByTeam(
      [{
        id: 'pending',
        proposed_by: 1,
        proposed_at: null,
        accepted_at: null,
        processes_at: null,
        approvals: 0,
        vetoes: 0,
        sides: [
          { team_id: 1, received: [{ player_id: 10, name: 'Eric Gordon' }] },
          { team_id: 2, received: [{ player_id: 11, name: 'Payton Pritchard' }] },
        ],
      }],
      [gordon, pritchard],
    )

    expect(incoming.get(1)?.map(p => p.player_name)).toEqual(['Eric Gordon'])
    expect(incoming.get(2)?.map(p => p.player_name)).toEqual(['Payton Pritchard'])
  })

  it('skips a pending player who has no stats for this period', () => {
    const missing = { ...player('Gone', 9), has_data: false }
    const incoming = pendingIncomingByTeam([trade(1, [{ player_id: 9, name: 'Gone' }])], [missing])
    expect(incoming.get(1)).toBeUndefined()
  })
})

describe('rosterWithPending', () => {
  it('appends incoming players and marks only those arrivals', () => {
    const roster = [player('Keeper', 1)]
    const arrival = player('Arrival', 2, 4)
    const { players, pendingKeys } = rosterWithPending(roster, [arrival])

    expect(players.map(p => p.player_name)).toEqual(['Keeper', 'Arrival'])
    expect([...pendingKeys]).toEqual(['id:2'])
  })

  it('does not duplicate a player already on the roster', () => {
    const keeper = player('Keeper', 1)
    const { players, pendingKeys } = rosterWithPending([keeper], [keeper])

    expect(players).toEqual([keeper])
    expect(pendingKeys.size).toBe(0)
  })
})
