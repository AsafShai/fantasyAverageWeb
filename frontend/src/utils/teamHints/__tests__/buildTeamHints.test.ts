import { describe, expect, it } from 'vitest'
import type { Player } from '../../../types/api'
import { buildTeamHints } from '../buildTeamHints'
import type { RankLookups } from '../types'
import { minimalRosterDay, minimalTeamDetail } from './fixtures'

function player(id: number, name: string, slot: string, positions: string[], gp = 20): Player {
  return {
    player_id: id,
    player_name: name,
    pro_team: 'LAL',
    positions,
    lineup_slot: slot,
    stats: {
      gp,
      minutes: gp * 24,
      pts: 15,
      reb: 5,
      ast: 3,
      stl: 1,
      blk: 1,
      fgm: 5,
      fga: 10,
      ftm: 2,
      fta: 3,
      fg_percentage: 0.5,
      ft_percentage: 0.67,
      three_pm: 1,
    },
    team_id: 1,
    status: 'ONTEAM',
    has_data: true,
  }
}

function emptyRanks(): RankLookups {
  return {
    season: new Map(),
    last15: new Map(),
    poolSizeSeason: 100,
    poolSizeLast15: 100,
  }
}

describe('buildTeamHints', () => {
  it('suggests starting a much hotter bench player (L15)', () => {
    const hot = player(1, 'Hot Bench', 'BE', ['C'])
    const cold = player(2, 'Cold Starter', 'C', ['C'])
    const ranks = emptyRanks()
    ranks.last15.set(1, { rank: 40, window: 'last_15' })
    ranks.last15.set(2, { rank: 150, window: 'last_15' })

    const rosterDay = minimalRosterDay([
      {
        player_id: 1,
        player_name: 'Hot Bench',
        positions: ['C'],
        pro_team: 'LAL',
        lineup_slot: 'BE',
        opponent: 'SAC',
        status: 'scheduled',
        stats: null,
        added: false,
        dropped: false,
      },
      {
        player_id: 2,
        player_name: 'Cold Starter',
        positions: ['C'],
        pro_team: 'LAL',
        lineup_slot: 'C',
        opponent: 'DEN',
        status: 'scheduled',
        stats: null,
        added: false,
        dropped: false,
      },
    ])

    const { all } = buildTeamHints({
      teamDetail: minimalTeamDetail([hot, cold]),
      ranks,
      last15GpByPlayerId: new Map([[1, 5]]),
      rosterDay,
    })
    expect(all.some((h) => h.id === 'lineup-consider-starting' && h.players?.some((pl) => pl.name === 'Hot Bench'))).toBe(true)
  })

  it('surfaces slot usage vs NBA pace when slots diverge', () => {
    const { all } = buildTeamHints({
      teamDetail: {
        ...minimalTeamDetail([]),
        slot_usage: {
          PG: { games_used: 44, cap: 82, remaining: 38 },
          SF: { games_used: 56, cap: 82, remaining: 26 },
        },
      },
      ranks: emptyRanks(),
      slotPace: { avgPace: 50, gameDaysLeft: 40, gameDaysElapsed: 40 },
    })
    const hint = all.find(h => h.id === 'schedule-slot-usage-gaps')
    expect(hint).toBeDefined()
    expect(hint!.evidence?.guidance).toBeDefined()
    const guidance = hint!.evidence!.guidance as { fillFirst: { slot: string }[]; avoidIfPossible: { slot: string }[] }
    expect(guidance.fillFirst.some(c => c.slot === 'PG')).toBe(true)
    expect(guidance.avoidIfPossible.some(c => c.slot === 'SF')).toBe(true)
  })

  it('flags wasted IR slot when healthy and not on injury report', () => {
    const healthy = player(3, 'Healthy IR', 'IR', ['PG'])
    healthy.injured = false
    const { all } = buildTeamHints({
      teamDetail: minimalTeamDetail([healthy]),
      ranks: emptyRanks(),
      injuryStatusByPlayerName: new Map(),
      injuryStatusesKnown: true,
    })
    expect(all.some((h) => h.id === 'roster-ir-not-out')).toBe(true)
  })
})
