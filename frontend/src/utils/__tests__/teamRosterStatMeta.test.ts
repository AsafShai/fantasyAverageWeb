import { describe, expect, it } from 'vitest'
import type { Player } from '../../types/api'
import { buildTeamRosterStatMeta, playerUsgPct } from '../teamRosterStatMeta'

function mk(name: string, id: number, pts: number, usg?: number): Player {
  return {
    player_name: name,
    player_id: id,
    pro_team: 'LAL',
    positions: ['PG'],
    team_id: 1,
    status: 'ONTEAM',
    stats: {
      pts,
      reb: 5,
      ast: 5,
      stl: 1,
      blk: 0,
      fgm: 10,
      fga: 20,
      ftm: 2,
      fta: 2,
      fg_percentage: 0.5,
      ft_percentage: 1,
      three_pm: 1,
      minutes: 200,
      gp: 10,
      usg_pct: usg ?? null,
    },
  }
}

describe('buildTeamRosterStatMeta', () => {
  it('ranks players by equal-weight total Z for the period', () => {
    const players = [mk('Low', 1, 10), mk('High', 2, 40)]
    const meta = buildTeamRosterStatMeta(players, ['PTS'], new Set(), 'per_game')
    expect(meta.rankByPlayerId.get(2)).toBe(1)
    expect(meta.rankByPlayerId.get(1)).toBe(2)
    expect(meta.zByPlayerId.get(2)?.pts).toBeGreaterThan(meta.zByPlayerId.get(1)?.pts ?? 0)
  })

  it('reads usage from usg_pct', () => {
    expect(playerUsgPct(mk('Star', 3, 30, 32.5))).toBe(32.5)
    expect(playerUsgPct(mk('Bench', 4, 5))).toBeNull()
  })
})