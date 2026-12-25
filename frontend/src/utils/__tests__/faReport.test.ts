import { describe, it, expect } from 'vitest'
import {
  buildDraftedNameKeys,
  buildLastFaPickupByPlayerId,
  buildFaReportRows,
  FA_REPORT_MAX_SEASON_RANK,
  faReportCurrentStatus,
  FA_REPORT_STATUS_FREE_AGENT,
  FA_REPORT_STATUS_ON_TEAM,
  formatFaPickupDate,
} from '../faReport'
import type { DraftPick, Player } from '../../types/api'
import type { ActivityMove, ActivityTeam, LeagueActivity } from '../../types/activity'

function makePlayer(overrides: Partial<{ name: string; gp: number; pts: number; player_id: number }>): Player {
  return {
    player_id: overrides.player_id ?? 100,
    player_name: overrides.name ?? 'Player',
    pro_team: 'LAL',
    positions: ['PG'],
    stats: {
      pts: overrides.pts ?? 20,
      reb: 5,
      ast: 5,
      stl: 1,
      blk: 0.5,
      three_pm: 2,
      fg_percentage: 0.47,
      ft_percentage: 0.85,
      fgm: 8,
      fga: 17,
      ftm: 4,
      fta: 5,
      minutes: 30,
      gp: overrides.gp ?? 50,
    },
    team_id: 0,
    status: 'FREEAGENT',
    has_data: true,
  }
}

function makePick(name: string): DraftPick {
  return { player_id: null, pick: 1, round: 1, team_id: 1, team_name: 'Team A', player_name: name }
}

describe('buildDraftedNameKeys', () => {
  it('normalizes drafted names', () => {
    const keys = buildDraftedNameKeys([makePick('  LeBron James  ')])
    expect(keys.has('lebron james')).toBe(true)
  })
})

describe('buildLastFaPickupByPlayerId', () => {
  const teams: ActivityTeam[] = [{ team_id: 2, name: 'B Team', abbrev: 'BT' }]

  it('keeps the latest add per player', () => {
    const moves: ActivityMove[] = [
      {
        id: '1',
        kind: 'add',
        at: '2025-11-01T12:00:00Z',
        team_id: 2,
        other_team_id: null,
        trade_id: null,
        added: [{ player_id: 42, name: 'Free Guy' }],
        dropped: [],
      },
      {
        id: '2',
        kind: 'waiver',
        at: '2025-11-10T12:00:00Z',
        team_id: 2,
        other_team_id: null,
        trade_id: null,
        added: [{ player_id: 42, name: 'Free Guy' }],
        dropped: [],
      },
    ]
    const map = buildLastFaPickupByPlayerId(moves, teams)
    expect(map.get(42)?.at).toBe('2025-11-10T12:00:00Z')
    expect(map.get(42)?.kind).toBe('waiver')
    expect(map.get(42)?.team_name).toBe('B Team')
  })

  it('ignores drops and trades without add', () => {
    const moves: ActivityMove[] = [
      {
        id: '1',
        kind: 'drop',
        at: '2025-11-01T12:00:00Z',
        team_id: 2,
        other_team_id: null,
        trade_id: null,
        added: [],
        dropped: [{ player_id: 99, name: 'X' }],
      },
    ]
    expect(buildLastFaPickupByPlayerId(moves, teams).size).toBe(0)
  })
})

describe('buildFaReportRows', () => {
  it('excludes drafted players and includes undrafted with FA pickup', () => {
    const drafted = makePlayer({ name: 'Drafted Star', player_id: 1, gp: 60 })
    const free = makePlayer({ name: 'Still Free', player_id: 2, gp: 40, pts: 25 })
    const activity: LeagueActivity = {
      pending_trades: [], current_pickups: [], pickups: [],
      season_id: 2027,
      season_over: false,
      latest_date: '2025-10-05',
      categories: ['PTS'],
      teams: [{ team_id: 3, name: 'C Team', abbrev: 'CT' }],
      moves: [
        {
          id: 'a',
          kind: 'add',
          at: '2025-10-05T00:00:00Z',
          team_id: 3,
          other_team_id: null,
          trade_id: null,
          added: [{ player_id: 2, name: 'Still Free' }],
          dropped: [],
        },
      ],
      trades: [],
      released: [],
      last_updated: '2025-10-05T00:00:00Z',
    }
    const rows = buildFaReportRows(
      [makePick('Drafted Star')],
      [drafted, free, ...Array.from({ length: 20 }, (_, i) => makePlayer({ name: `F ${i}`, player_id: 100 + i, gp: 55 }))],
      activity,
      'per_game',
    )
    const names = rows.map(r => r.player_name)
    expect(names).not.toContain('Drafted Star')
    const row = rows.find(r => r.player_name === 'Still Free')
    expect(row?.lastFaPickup?.team_name).toBe('C Team')
    expect(row?.valueRank).not.toBeNull()
    expect(row!.valueRank!).toBeLessThanOrEqual(FA_REPORT_MAX_SEASON_RANK)
  })

  it('adds the current holder\'s since-pickup line', () => {
    const held = { ...makePlayer({ name: 'Held Guy', player_id: 2, gp: 40 }), status: 'ONTEAM' as const, team_id: 3 }
    const moved = { ...makePlayer({ name: 'Moved Guy', player_id: 4, gp: 40 }), status: 'ONTEAM' as const, team_id: 5 }
    const stint = (player_id: number, team_id: number) => ({
      player_id, name: '', team_id, start: '2025-11-02', end: '2025-12-01', days: 30, games_played: 12, team_games: 14,
      totals: {}, exit: 'on_roster' as const, exit_trade_id: null, picked_up_after: null,
      value: { rank: 87, of: 300, z: 0.42, cat_z: {}, cat_rank: {} },
    })
    const activity: LeagueActivity = {
      pending_trades: [], pickups: [],
      season_id: 2027, season_over: false, latest_date: null, categories: ['PTS'], teams: [], moves: [], trades: [],
      released: [], last_updated: '', current_pickups: [stint(2, 3), stint(4, 3)],
    }
    const pool = [held, moved, ...Array.from({ length: 20 }, (_, i) => makePlayer({ name: `F ${i}`, player_id: 100 + i, gp: 55 }))]
    const rows = buildFaReportRows([], pool, activity, 'per_game')
    expect(rows.find(r => r.player_id === 2)?.sincePickup).toEqual({ start: '2025-11-02', gp: 12, totalZ: 0.42, rank: 87, of: 300 })
    // A stint for another team is not the current holder's.
    expect(rows.find(r => r.player_id === 4)?.sincePickup).toBeNull()
  })

  it('marks rostered players traded after their last pickup', () => {
    const held = { ...makePlayer({ name: 'Traded Guy', player_id: 2, gp: 40 }), status: 'ONTEAM' as const, team_id: 5 }
    const before = { ...makePlayer({ name: 'Early Trade', player_id: 4, gp: 40 }), status: 'ONTEAM' as const, team_id: 3 }
    const move = (id: string, kind: 'add' | 'trade', at: string, player_id: number) => ({
      id, kind, at, team_id: 3, other_team_id: kind === 'trade' ? 5 : null, trade_id: kind === 'trade' ? id : null,
      added: [{ player_id, name: '' }], dropped: [],
    })
    const activity: LeagueActivity = {
      pending_trades: [], current_pickups: [], pickups: [],
      season_id: 2027, season_over: false, latest_date: null, categories: ['PTS'],
      teams: [{ team_id: 3, name: 'C Team', abbrev: 'CT' }], trades: [], released: [], last_updated: '',
      moves: [
        move('a', 'add', '2025-11-01T00:00:00Z', 2),
        move('t', 'trade', '2025-11-10T00:00:00Z', 2),
        move('t0', 'trade', '2025-10-20T00:00:00Z', 4),
        move('b', 'add', '2025-11-01T00:00:00Z', 4),
      ],
    }
    const pool = [held, before, ...Array.from({ length: 20 }, (_, i) => makePlayer({ name: `F ${i}`, player_id: 100 + i, gp: 55 }))]
    const rows = buildFaReportRows([], pool, activity, 'per_game')
    expect(rows.find(r => r.player_id === 2)?.tradedSincePickup).toBe(true)
    expect(rows.find(r => r.player_id === 4)?.tradedSincePickup).toBe(false)
  })

  it('excludes undrafted players outside the top season rank cutoff (full-pool rank)', () => {
    const low = makePlayer({ name: 'Bench Fodder', player_id: 50, gp: 70, pts: 1 })
    const fillers = Array.from({ length: FA_REPORT_MAX_SEASON_RANK + 5 }, (_, i) =>
      makePlayer({ name: `Rank Filler ${i}`, player_id: 200 + i, gp: 70, pts: 15 + (i % 3) }),
    )
    const rows = buildFaReportRows([], [low, ...fillers], undefined, 'per_game')
    expect(rows.every(r => r.valueRank !== null && r.valueRank <= FA_REPORT_MAX_SEASON_RANK)).toBe(true)
    expect(rows.find(r => r.player_name === 'Bench Fodder')).toBeUndefined()
  })

  it('excludes undrafted players under min GP', () => {
    const low = makePlayer({ name: 'Short Sample', player_id: 8, gp: 3, pts: 30 })
    const rows = buildFaReportRows([], [low], undefined, 'per_game')
    expect(rows).toHaveLength(0)
  })

  it('works without activity', () => {
    const free = makePlayer({ name: 'Never Added', player_id: 5, gp: 30 })
    const rows = buildFaReportRows([], [free], undefined, 'per_game')
    expect(rows).toHaveLength(1)
    expect(rows[0].lastFaPickup).toBeNull()
  })
})

describe('faReportCurrentStatus', () => {
  it('maps roster to Still on team vs Free Agent', () => {
    expect(
      faReportCurrentStatus({
        player_id: 1,
        player_name: 'A',
        pro_team: 'LAL',
        fantasy_status: 'ONTEAM',
        fantasy_team_id: 3,
        fantasy_team_name: 'Roy',
        gp: 20,
        totalZ: 1,
        valueRank: 10,
        lastFaPickup: null,
        sincePickup: null,
        tradedSincePickup: false,
      }),
    ).toBe(FA_REPORT_STATUS_ON_TEAM)
    expect(
      faReportCurrentStatus({
        player_id: 2,
        player_name: 'B',
        pro_team: 'BOS',
        fantasy_status: 'FREEAGENT',
        fantasy_team_id: 0,
        fantasy_team_name: null,
        gp: 20,
        totalZ: 1,
        valueRank: 11,
        lastFaPickup: null,
        sincePickup: null,
        tradedSincePickup: false,
      }),
    ).toBe(FA_REPORT_STATUS_FREE_AGENT)
  })
})

describe('formatFaPickupDate', () => {
  it('formats ISO dates', () => {
    expect(formatFaPickupDate('2025-11-03T15:00:00Z')).toMatch(/2025/)
  })
})
