import { describe, expect, it } from 'vitest'
import type { Player } from '../../types/api'
import { rosterTotals, rosterUsage } from '../teamRoster'
import { rosterStatHeatEligible } from '../teamRosterStatMeta'

const player = (player_id: number, player_name: string, over: Partial<Player> = {}, stats: Partial<Player['stats']> = {}) => ({
  player_id, player_name, pro_team: 'LAL', positions: ['C'], lineup_slot: 'BE', team_id: 1, status: 'ONTEAM', ...over,
  stats: { minutes: 300, pts: 100, reb: 50, ast: 20, stl: 5, blk: 5, three_pm: 10, fgm: 40, fga: 80, ftm: 10, fta: 20, fg_percentage: 0.5, ft_percentage: 0.5, gp: 10, ...stats },
}) as Player

const guard = player(1, 'Zed Guard', { positions: ['PG'], lineup_slot: 'PG' })
const centre = player(2, 'Abe Centre', { pro_team: 'BOS' }, { pts: 120, gp: 20, fgm: 10, fga: 40 })
const roster = [centre, guard]

describe('rosterUsage', () => {
  it('takes the number of the league list when the player has none of his own', () => {
    const league = new Map([[2, 31]])
    expect(rosterUsage(centre, league)).toBe(31)
    expect(rosterUsage(guard, league)).toBeNull()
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

describe('makes and attempts', () => {
  it('are averaged per player, like the other stats', () => {
    expect(rosterTotals(roster, true)).toMatchObject({ fgm: 2.25, fga: 5 }) // (4 + 0.5) / 2 and (8 + 2) / 2
  })
  it('are never colored', () => {
    for (const key of ['fgm', 'fga', 'ftm', 'fta'] as const) expect(rosterStatHeatEligible(key)).toBe(false)
    expect(rosterStatHeatEligible('fg_percentage')).toBe(true)
  })
})
