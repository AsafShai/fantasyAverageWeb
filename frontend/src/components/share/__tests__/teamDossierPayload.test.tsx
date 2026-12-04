import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Player, TeamDetail, TeamTimeSeriesPoint } from '../../../types/api'
import { TeamDossierShareCard } from '../TeamDossierShareCard'
import { activityCounts, buildTeamDossier, bumpRanks, categoryValue, rosterOrigin, seriesThrough, teamShareMessage } from '../teamDossierPayload'

function player(id: number, name: string, pts: number): Player {
  const gp = 10
  return {
    player_id: id,
    player_name: name,
    pro_team: 'OKC',
    positions: id === 1 ? ['PG', 'SG'] : ['C'],
    team_id: 3,
    status: 'ONTEAM',
    stats: {
      pts: pts * gp, reb: 5 * gp, ast: 5 * gp, stl: gp, blk: gp, three_pm: gp,
      fg_percentage: 0.5, ft_percentage: 0.8,
      fgm: 8 * gp, fga: 16 * gp, ftm: 4 * gp, fta: 5 * gp,
      minutes: 30 * gp, gp,
    },
  }
}

function detail(rank: number, points: number, ptsPoints: number, players?: Player[]): TeamDetail {
  return {
    team: { team_id: 3, team_name: 'Brick City Ballers' },
    espn_url: '',
    players,
    ranking_stats: {
      rank, total_points: points, gp: 100,
      team: { team_id: 3, team_name: 'Brick City Ballers' },
      fg_percentage: 0.5, ft_percentage: 0.8, three_pm: 10, ast: 20, reb: 40, stl: 8, blk: 5, pts: 100,
    },
    raw_averages: {
      gp: 312, fg_percentage: 0.48, ft_percentage: 0.8, three_pm: 1, ast: 2, reb: 4, stl: 1, blk: 1, pts: 10,
      team: { team_id: 3, team_name: 'Brick City Ballers' },
    },
    category_ranks: { PTS: ptsPoints, TO: 2 },
    slot_usage: { PG: { games_used: 40, cap: 82, remaining: 42 } },
    shot_chart: {
      team: { team_id: 3, team_name: 'Brick City Ballers' },
      fgm: 0, fga: 0, fg_percentage: 0, ftm: 0, fta: 0, ft_percentage: 0, gp: 0,
    },
    data_date: '2026-12-03',
  }
}

const series: TeamTimeSeriesPoint[] = [
  { date: '2026-11-01', team_id: 3, team_name: 'Brick City Ballers', rk_total: 70, rk_pts: 8 },
  { date: '2026-11-01', team_id: 4, team_name: 'Other', rk_total: 60, rk_pts: 4 },
  { date: '2026-12-01', team_id: 3, team_name: 'Brick City Ballers', rk_total: 80, rk_pts: 10 },
  { date: '2026-12-01', team_id: 4, team_name: 'Other', rk_total: 90, rk_pts: 6 },
]

function dossier() {
  const roster = [player(1, 'Star', 30), player(2, 'Role', 10), player(3, 'Mid', 20)]
  return buildTeamDossier({
    teamId: 3,
    teamCount: 12,
    periods: [
      { key: 'season', detail: detail(3, 70, 10, roster) },
      { key: 'last_30', detail: detail(2, 80, 11) },
      { key: 'last_15', detail: detail(4, 60, 8) },
      { key: 'last_7', detail: detail(1, 90, 12) },
    ],
    players: roster,
    series,
  })
}

describe('roster origin', () => {
  const moves = [
    { id: '1', kind: 'trade' as const, at: '2026-11-01', team_id: 3, other_team_id: 4, trade_id: 't', added: [{ player_id: 2, name: 'Role' }], dropped: [] },
    { id: '2', kind: 'add' as const, at: '2026-11-20', team_id: 3, other_team_id: null, trade_id: null, added: [{ player_id: 3, name: 'Mid' }], dropped: [] },
    { id: '3', kind: 'add' as const, at: '2026-10-01', team_id: 3, other_team_id: null, trade_id: null, added: [{ player_id: 1, name: 'Star' }], dropped: [] },
  ]
  const picks = [{ pick: 1, round: 1, team_id: 3, team_name: 'Brick', player_name: 'Star' }]

  it('uses the latest arrival, and a draft only when nothing came after it', () => {
    expect(rosterOrigin(1, 'Star', 3, moves, picks)).toBe('pickup')
    expect(rosterOrigin(2, 'Role', 3, moves, picks)).toBe('trade')
    expect(rosterOrigin(3, 'Mid', 3, moves, picks)).toBe('pickup')
    expect(rosterOrigin(9, 'Keeper', 3, [], picks)).toBe(null)
    expect(rosterOrigin(9, 'Star', 3, [], picks)).toBe('draft')
  })

  it('counts the other side of a trade as players that team received', () => {
    const otherSide = [{
      id: 't', kind: 'trade' as const, at: '2026-11-02', team_id: 4, other_team_id: 8, trade_id: 't',
      added: [{ player_id: 10, name: 'Quickley' }],
      dropped: [{ player_id: 11, name: 'Matas Buzelis' }],
    }]
    expect(rosterOrigin(11, 'Matas Buzelis', 8, otherSide, [])).toBe('trade')
    expect(rosterOrigin(10, 'Quickley', 4, otherSide, [])).toBe('trade')
    expect(rosterOrigin(11, 'Matas Buzelis', 4, otherSide, [])).toBe(null)
  })

  it('counts trades, free-agent adds, and free-agent drops for one team', () => {
    const moves = [
      { id: 't', kind: 'trade' as const, at: '2026-11-02', team_id: 4, other_team_id: 8, trade_id: 't', added: [{ player_id: 10, name: 'A' }], dropped: [{ player_id: 11, name: 'B' }] },
      { id: 'a', kind: 'add' as const, at: '2026-11-03', team_id: 8, other_team_id: null, trade_id: null, added: [{ player_id: 12, name: 'C' }], dropped: [] },
      { id: 'w', kind: 'waiver' as const, at: '2026-11-04', team_id: 8, other_team_id: null, trade_id: null, added: [{ player_id: 13, name: 'D' }], dropped: [{ player_id: 14, name: 'E' }] },
      { id: 'd', kind: 'drop' as const, at: '2026-11-05', team_id: 8, other_team_id: null, trade_id: null, added: [], dropped: [{ player_id: 15, name: 'F' }] },
      { id: 'td', kind: 'trade_drop' as const, at: '2026-11-06', team_id: 8, other_team_id: null, trade_id: null, added: [], dropped: [{ player_id: 16, name: 'G' }] },
    ]
    expect(activityCounts(8, moves)).toEqual({ trades: 1, adds: 2, drops: 2 })
  })
})

describe('team dossier payload', () => {
  it('averages tied roto totals into one rank', () => {
    expect(bumpRanks([{ teamId: 1, value: 10 }, { teamId: 2, value: 10 }]).get(1)).toBe(1.5)
  })

  it('sorts the roster by season rank and turns roto points into places', () => {
    const card = dossier()
    expect(card.roster.map((row) => row.name)).toEqual(['Star', 'Mid', 'Role'])
    expect(card.roster[0].rank).toBe(1)
    expect(card.roster[0].positions).toBe('PG/SG')
    expect(card.categories).toEqual(['PTS'])
    expect(card.current[0].points).toBe(10)
    expect(card.current[0].tone).toBe('high')
    expect(card.windows[0].cells.map((cell) => cell.place)).toEqual([3, 2, 5, 1])
    expect(card.periods.find((period) => period.key === 'last_7')?.best).toBe(true)
    expect(card.slots[0]).toMatchObject({ slot: 'PG', used: 40, remaining: 42 })
  })

  it('builds category, total and rank series from the averages table', () => {
    const card = dossier()
    const pts = card.charts.find((chart) => chart.label === 'PTS')
    const total = card.charts.find((chart) => chart.label === 'Total')
    const rank = card.charts.find((chart) => chart.label === 'Rank')
    expect(pts?.values).toEqual([8, 10])
    expect(total?.values).toEqual([70, 80])
    expect(rank?.values).toEqual([1, 2])
    expect(rank?.rankChart).toBe(true)
    // The baseline is an average team: the middle place, and that times the categories for the total.
    expect(pts?.middle).toBe(6.5)
    expect(total?.middle).toBe(6.5 * card.categories.length)
    expect(rank?.middle).toBe(6.5)
    expect(teamShareMessage(card, 'https://example.test/team/3')).toBe(
      'Brick City Ballers #3 · 70 roto points\nhttps://example.test/team/3',
    )
  })
})

describe('team dossier roster', () => {
  it('marks a player in the IR slot', () => {
    const roster = [player(1, 'Star', 30), { ...player(2, 'Hurt', 10), lineup_slot: 'IR' }]
    const card = buildTeamDossier({
      teamId: 3, teamCount: 12, periods: [{ key: 'season', detail: detail(3, 70, 10, roster) }],
      players: roster, series: null,
    })
    expect(card.roster.find((row) => row.name === 'Hurt')?.ir).toBe(true)
    expect(card.roster.find((row) => row.name === 'Star')?.ir).toBe(false)
    render(<TeamDossierShareCard dark={false} dossier={card} />)
    expect(screen.getByTestId('team-roster').querySelectorAll('[aria-label="On IR"]')).toHaveLength(1)
    // The roster line labels itself; the legend keeps only how players joined.
    expect(screen.getByTestId('team-roster-legend')).not.toHaveTextContent('IR')
    expect(screen.getByTestId('team-roster')).toHaveTextContent('IR')
  })
})

describe('team dossier labels', () => {
  it('dates the poster by the last standings day the team is in', () => {
    expect(seriesThrough(3, series)).toBe('Dec 1')
    expect(seriesThrough(99, series)).toBeNull()
    expect(seriesThrough(3, null)).toBeNull()
  })

  it('formats a category average, a percentage with one decimal', () => {
    const team = detail(3, 70, 10)
    team.ranking_stats.stats = { 'FG%': 0.4529, PTS: 16.507 }
    expect(categoryValue(team, 'FG%')).toBe('45.3%')
    expect(categoryValue(team, 'PTS')).toBe('16.5')
    expect(categoryValue(team, 'REB')).toBeNull()
    expect(categoryValue(null, 'PTS')).toBeNull()
  })
})

describe('TeamDossierShareCard', () => {
  it('shows the roster, windows and season charts', () => {
    render(<TeamDossierShareCard dark={false} dossier={dossier()} />)
    expect(screen.getByTestId('team-roster')).toHaveTextContent('Star')
    expect(screen.queryByTestId('team-windows')).not.toBeInTheDocument()
    expect(screen.getByTestId('team-charts')).toHaveTextContent('Rank')
    expect(screen.getByTestId('team-slots')).toHaveTextContent('PG')
    expect(screen.getByTestId('team-places')).toHaveTextContent('10')
  })
})
