import { describe, expect, it } from 'vitest'
import type { Player, PlayerMatchup } from '../../types/api'
import {
  displayedProjectionStats, matchupLabel, projectionCategoryZ, projectionLineZ, projectionScoreExplanation, projectionSortValue, projectionZHeat, projectionZPool, sortProjectionRows,
} from '../projectionDisplay'

const DEF = { pts: 15, reb: 15, ast: 15, stl: 15, blk: 15, three_pm: 15, fg_pct: 15 }

function row(name: string, pts: number, min: number, status: 'green' | 'red' = 'green'): PlayerMatchup {
  return {
    player_name: name,
    pro_team: 'LAL',
    opponent: 'POR',
    is_home: true,
    pace: 100,
    league_avg_pace: 100,
    positions: ['PG'],
    def_ranks: DEF,
    def_values: DEF,
    league_avg_def_values: DEF,
    on_depth_chart: true,
    injury_status: null,
    injury_source: null,
    injury_return: null,
    game_date: '2026-10-21',
    projection: status === 'red'
      ? { default_minutes: 0, base_minutes: null, status: 'red', reason: 'none', stats: null, counted_out: false, out_teammates: [], out_unseen: [], out_known: true, significant: false }
      : {
          default_minutes: min,
          base_minutes: min,
          status: 'green',
          reason: '',
          counted_out: false,
          out_teammates: [],
          out_unseen: [],
          out_known: true,
          significant: true,
          stats: { pts, reb: 5, ast: 5, three_pm: 2, stl: 1, blk: 1, fgm: 8, fga: 16, fg_pct: 0.5, ftm: 4, fta: 5, ft_pct: 0.8 },
        },
  }
}

describe('projectionDisplay', () => {
  it('sorts by the model line and keeps players with no data last', () => {
    const rows = [row('Bea', 18, 30), row('Ace', 24, 34), row('Rookie', 0, 0, 'red')]
    expect(sortProjectionRows(rows, 'pts', 'desc').map(item => item.player_name)).toEqual(['Ace', 'Bea', 'Rookie'])
    expect(sortProjectionRows(rows, 'min', 'asc').map(item => item.player_name)).toEqual(['Bea', 'Ace', 'Rookie'])
    expect(projectionSortValue(rows[2], 'pts')).toBe(Number.NEGATIVE_INFINITY)
  })

  it('labels a home or road matchup', () => {
    expect(matchupLabel({ pro_team: 'LAL', is_home: true, opponent: 'POR' })).toBe('LAL vs POR')
    expect(matchupLabel({ pro_team: 'LAL', is_home: false, opponent: 'POR' })).toBe('LAL @ POR')
  })

  it('scores a projected line against the slate when the season pool is empty', () => {
    const slate = [row('Ace', 30, 36), row('Bea', 12, 28)]
    const emptySeason = [{ player_name: 'Idle', pro_team: 'LAL', positions: ['PG'], team_id: 1, status: 'ONTEAM', stats: {} } as Player]
    const pool = projectionZPool(emptySeason, slate)
    expect(pool).toHaveLength(2)
    const high = projectionCategoryZ(slate[0], slate[0].projection!.stats!, pool)
    const low = projectionCategoryZ(slate[1], slate[1].projection!.stats!, pool)
    expect(high.PTS).toBeGreaterThan(0.5)
    expect(low.PTS).toBeLessThan(-0.5)
    expect(projectionZHeat(high.PTS)?.direction).toBe('above')
    expect(projectionZHeat(low.PTS)?.direction).toBe('below')
    expect(projectionZHeat(0.2)).toBeUndefined()
    const highZ = projectionLineZ(slate[0], slate[0].projection!.stats!, pool)
    const lowZ = projectionLineZ(slate[1], slate[1].projection!.stats!, pool)
    expect(highZ).toBeGreaterThan(lowZ!)
    expect(highZ).toBeCloseTo(
      (['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'] as const)
        .reduce((sum, cat) => sum + (high[cat] ?? 0), 0) / 8,
    )
    expect(sortProjectionRows(slate, 'z', 'desc', pool).map(item => item.player_name)).toEqual(['Ace', 'Bea'])
    const explained = projectionScoreExplanation(slate[0], slate[0].projection!.stats!, pool)
    expect(explained?.totalZ).toBeCloseTo(highZ!)
    expect(explained?.categories.map(line => line.category)).toEqual(['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'])
  })

  it('scores the integer line when integer projections are on', () => {
    const slate = [row('Ace', 30.4, 36), row('Bea', 12.4, 28)]
    const rawPool = projectionZPool(undefined, slate, false)
    const intPool = projectionZPool(undefined, slate, true)
    const raw = projectionCategoryZ(slate[0], slate[0].projection!.stats!, rawPool)
    const shown = displayedProjectionStats(slate[0].projection!.stats!, true)
    const integer = projectionCategoryZ(slate[0], shown, intPool)
    expect(shown.pts).not.toBe(slate[0].projection!.stats!.pts)
    expect(integer.PTS).not.toBe(raw.PTS)
  })

  it('prefers season players who have played', () => {
    const season: Player[] = [
      seasonPlayer('Star', 28),
      seasonPlayer('Role', 10),
    ]
    const pool = projectionZPool(season, [row('Ace', 30, 36)])
    expect(pool.map(player => player.player_name)).toEqual(['Star', 'Role'])
  })
})

function seasonPlayer(name: string, pts: number): Player {
  return {
    player_name: name,
    pro_team: 'LAL',
    positions: ['PG'],
    team_id: 1,
    status: 'ONTEAM',
    player_id: 1,
    stats: {
      pts, reb: 5, ast: 5, stl: 1, blk: 0.5, three_pm: 2,
      fg_percentage: 0.47, ft_percentage: 0.85,
      fgm: 8, fga: 17, ftm: 4, fta: 5, minutes: 30, gp: 70,
    },
  }
}
