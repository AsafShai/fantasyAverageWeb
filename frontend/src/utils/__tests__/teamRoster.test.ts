import { describe, expect, it } from 'vitest'
import type { Player } from '../../types/api'
import { rosterColumns, rosterStatColumns, rosterTotals, rosterUsage, sortRoster } from '../teamRoster'
import { rosterStatHeatEligible } from '../teamRosterStatMeta'

const player = (player_id: number, player_name: string, over: Partial<Player> = {}, stats: Partial<Player['stats']> = {}) => ({
  player_id, player_name, pro_team: 'LAL', positions: ['C'], lineup_slot: 'BE', team_id: 1, status: 'ONTEAM', ...over,
  stats: { minutes: 300, pts: 100, reb: 50, ast: 20, stl: 5, blk: 5, three_pm: 10, fgm: 40, fga: 80, ftm: 10, fta: 20, fg_percentage: 0.5, ft_percentage: 0.5, gp: 10, ...stats },
}) as Player

const guard = player(1, 'Zed Guard', { positions: ['PG'], lineup_slot: 'PG' })
const centre = player(2, 'Abe Centre', { pro_team: 'BOS' }, { pts: 120, gp: 20, fgm: 10, fga: 40 })
const roster = [centre, guard]
const ctx = {
  showAverages: true, opponents: new Map<string, string>(), weekDays: [],
  rankByPlayerId: new Map([[1, 7]]), leagueUsage: new Map([[2, 31]]),
}
const ids = (key: string | null, order: 'asc' | 'desc' = 'asc', over = {}) => sortRoster(roster, key, order, { ...ctx, ...over }).map(p => p.player_id)

describe('sortRoster', () => {
  it('keeps the given order without a sort', () => {
    expect(ids(null)).toEqual([2, 1])
  })
  it('sorts by lineup slot, position, name and team', () => {
    expect(ids('lineup_slot')).toEqual([1, 2])
    expect(ids('positions')).toEqual([1, 2])
    expect(ids('player_name')).toEqual([2, 1])
    expect(ids('pro_team', 'desc')).toEqual([1, 2])
  })
  it('sorts stats by what is shown: per game or total', () => {
    expect(ids('pts', 'desc')).toEqual([1, 2])
    expect(ids('pts', 'desc', { showAverages: false })).toEqual([2, 1])
  })
  it('puts players without a rank last, and reads usage from the league list', () => {
    expect(ids('rank')).toEqual([1, 2])
    expect(ids('usg_pct', 'desc')).toEqual([2, 1])
    expect(rosterUsage(guard, ctx.leagueUsage)).toBeNull()
  })
})

describe('rosterTotals', () => {
  it('sums and works out percentages from the shots', () => {
    const t = rosterTotals(roster, false)
    expect(t).toMatchObject({ pts: 220, gp: 30, fgm: 50, fga: 120 })
    expect(t.fg_percentage).toBeCloseTo(50 / 120)
  })
  it('is all zeros with nobody included', () => {
    expect(rosterTotals([], true).pts).toBe(0)
  })
})

describe('columns', () => {
  it('labels averages and totals apart', () => {
    expect(rosterStatColumns(true).map(c => c.label)).toContain('PPG')
    expect(rosterStatColumns(false).map(c => c.label)).toContain('PTS')
  })
  it('puts makes and attempts after their percentage, averaged and sorted like the other stats', () => {
    expect(rosterStatColumns(true).map(c => c.label).slice(3, 9)).toEqual(['FG%', 'FGM', 'FGA', 'FT%', 'FTM', 'FTA'])
    expect(rosterTotals(roster, true)).toMatchObject({ fgm: 2.25, fga: 5 }) // (4 + 0.5) / 2 and (8 + 2) / 2
    expect(ids('fga', 'desc')).toEqual([1, 2])
  })
  it('never colors makes and attempts', () => {
    for (const key of ['fgm', 'fga', 'ftm', 'fta'] as const) expect(rosterStatHeatEligible(key)).toBe(false)
    expect(rosterStatHeatEligible('fg_percentage')).toBe(true)
  })
  it('swaps the stats for the days in the schedule view', () => {
    const days = [{ date: '2026-10-19', weekday: 'Mon', label: '10/19' }]
    const keys = rosterColumns(true, rosterStatColumns(true), days).map(c => c.key)
    expect(keys).toEqual(['lineup_slot', 'player_name', 'positions', 'pro_team', 'day:2026-10-19', 'week_games'])
    expect(rosterColumns(false, rosterStatColumns(true), days).map(c => c.key)).toContain('include')
  })
})
