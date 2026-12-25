import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderWithProviders } from '../../../test/helpers'
import LeagueHistoryView from '../LeagueHistoryView'
import type { PlayerLeagueHistory } from '../../../types/activity'

const history: PlayerLeagueHistory = {
  season_id: 2026,
  player_id: 10,
  teams: [
    { team_id: 2, name: 'Machlins team', abbrev: 'MT' },
    { team_id: 1, name: 'DORELIT', abbrev: 'LA' },
  ],
  moves: [{
    id: 'd',
    kind: 'draft',
    at: '2026-10-15T16:00:00Z',
    team_id: 1,
    from_team_id: null,
    pick: 4,
    round: 1,
    swapped: [],
    in_trade: false,
    trade_sides: [],
    trade_drops: [],
  }],
  stints: [{ team_id: 1, start: '2026-10-15T16:00:00Z', end: null }],
  categories: ['PTS', 'FG%'],
  stint_stats_ready: true,
  stint_stats: [{
    usg: null, usage_games: 0, z: null,
    team_id: 2,
    start: '2026-11-14',
    end: '2026-11-15',
    current: true,
    games_played: 2,
    totals: { PTS: 20, FGM: 8, FGA: 16 },
    started: { usg: null, usage_games: 0, z: null, gp: 1, totals: { PTS: 16, FGM: 6, FGA: 10 } },
    bench: { usg: null, usage_games: 0, z: null, gp: 1, totals: { PTS: 4, FGM: 2, FGA: 6 } },
    ir: null,
    unsplit_games: 0,
  }],
  last_updated: '2026-11-15T00:00:00Z',
}

describe('fantasy team stat lines', () => {
  it('puts All games first and selects it by default', async () => {
    const user = userEvent.setup()
    renderWithProviders(<LeagueHistoryView history={history} />)
    const row = () => within(screen.getByTestId('stint-table')).getAllByRole('row')[1]
    const cells = () => within(row()).getAllByRole('cell').map((td) => td.textContent)

    const options = within(screen.getByRole('group', { name: 'Games counted' })).getAllByRole('button')
    expect(options.map((button) => button.textContent)).toEqual(['All games', 'Started only'])
    expect(options[0]).toHaveAttribute('aria-pressed', 'true')
    expect(cells()).toEqual(['2', '–', '–', '10.0', '0.500', '–'])
    await user.click(screen.getByRole('button', { name: 'Started only' }))
    expect(cells()).toEqual(['1', '–', '–', '16.0', '0.600', '–'])
    await user.click(screen.getByRole('button', { name: 'Totals' }))
    expect(cells()).toEqual(['1', '–', '–', '16', '0.600', '–'])
  })

  it('shows each stretch above the moves, with started and bench', async () => {
    const user = userEvent.setup()
    renderWithProviders(<LeagueHistoryView history={history} />)

    const text = document.body.textContent ?? ''
    expect(text.indexOf('With each team')).toBeGreaterThan(-1)
    expect(text.indexOf('With each team')).toBeLessThan(text.indexOf('Moves, newest first'))
    expect(screen.queryByText('Started')).toBeNull()
    expect(screen.queryByText('Bench')).toBeNull()
    expect(screen.queryByText('IR')).toBeNull()
    expect(screen.getByText('10.0')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: /MT/ }))
    expect(screen.getByText('Started')).toBeTruthy()
    expect(screen.getByText('Bench')).toBeTruthy()
    expect(screen.getByText('16.0')).toBeTruthy()
    expect(screen.getByText('4.0')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Totals' }))
    expect(screen.queryByText('10.0')).toBeNull()
    expect(screen.getAllByText('20').length).toBeGreaterThan(0)
    expect(screen.getAllByText('0.500').length).toBeGreaterThan(0)
  })

  it('keeps the expanded role split unchanged when switching the summary mode', async () => {
    const user = userEvent.setup()
    renderWithProviders(<LeagueHistoryView history={history} />)
    const mobile = screen.getByTestId('stint-table')
    const table = within(mobile)
    const toggle = table.getByRole('button', { name: /MT/ })
    const details = () => table.getAllByRole('row').slice(2)
      .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))

    expect(table.queryByText('Started')).toBeNull()
    expect(table.queryByText('Bench')).toBeNull()

    await user.click(toggle)
    const split = details()
    expect(table.getByRole('rowheader', { name: 'Started' })).toBeVisible()
    expect(table.getByRole('rowheader', { name: 'Bench' })).toBeVisible()
    expect(split).toEqual([
      ['1', '–', '–', '16.0', '0.600', '–'],
      ['1', '–', '–', '4.0', '0.333', '–'],
    ])
    await user.click(screen.getByRole('button', { name: 'Started only' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(table.queryByText('10.0')).toBeNull()
    expect(details()).toEqual(split)
    await user.click(screen.getByRole('button', { name: 'All games' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(table.getByText('10.0')).toBeVisible()
    expect(details()).toEqual(split)

    await user.click(toggle)
    expect(table.queryByText('Started')).toBeNull()
  })

  it('sorts teams by the team line and keeps the split underneath', async () => {
    const user = userEvent.setup()
    const ranked: PlayerLeagueHistory = {
      ...history,
      teams: [...history.teams, { team_id: 3, name: 'Zero', abbrev: 'ZZ' }],
      stint_stats: [
        {
          ...history.stint_stats![0],
          games_played: 1,
          totals: { PTS: 30, FGM: 8, FGA: 16 },
          started: { usg: null, usage_games: 0, z: null, gp: 1, totals: { PTS: 30, FGM: 8, FGA: 16 } },
          bench: { usg: null, usage_games: 0, z: null, gp: 0, totals: {} },
        },
        {
          ir: null, usg: null, usage_games: 0, z: null,
          team_id: 1,
          start: '2026-10-20',
          end: '2026-10-27',
          current: false,
          games_played: 4,
          totals: { PTS: 40, FGM: 10, FGA: 40 },
          started: { usg: null, usage_games: 0, z: null, gp: 1, totals: { PTS: 4, FGM: 1, FGA: 4 } },
          bench: { usg: null, usage_games: 0, z: null, gp: 3, totals: { PTS: 36, FGM: 9, FGA: 36 } },
          unsplit_games: 0,
        },
        {
          ir: null, usg: null, usage_games: 0, z: null,
          team_id: 3,
          start: '2026-11-01',
          end: '2026-11-02',
          current: false,
          games_played: 0,
          totals: {},
          started: { usg: null, usage_games: 0, z: null, gp: 0, totals: {} },
          bench: { usg: null, usage_games: 0, z: null, gp: 0, totals: {} },
          unsplit_games: 0,
        },
      ],
    }
    renderWithProviders(<LeagueHistoryView history={ranked} />)
    const table = screen.getByTestId('stint-table')
    const names = () => [...table.querySelectorAll('tbody th')].map((th) => th.textContent ?? '')

    expect(names()[0]).toContain('MT')
    await user.click(within(table).getByRole('button', { name: 'PTS' }))
    expect(within(table).getByRole('columnheader', { name: 'PTS' })).toHaveAttribute('aria-sort', 'descending')
    // Per game: MT 30.0, LA 10.0. A team with no games stays last, not treated as zero.
    expect(names()[0]).toContain('MT')
    expect(names()[1]).toContain('LA')
    expect(names()[2]).toContain('ZZ')

    await user.click(within(table).getByRole('button', { name: /MT/ }))
    await user.click(screen.getByRole('button', { name: 'Totals' }))
    // Totals flip them: LA 40, MT 30. Started and Bench stay under MT.
    const rows = names()
    expect(rows[0]).toContain('LA')
    expect(rows[1]).toContain('MT')
    expect(rows[2]).toContain('Started')
    expect(rows[3]).toContain('Bench')
    expect(rows[4]).toContain('ZZ')
  })

  it('shows minutes, usage and Z, and sorts by them', async () => {
    const user = userEvent.setup()
    const rated: PlayerLeagueHistory = {
      ...history,
      stint_stats: [
        {
          ...history.stint_stats![0],
          totals: { PTS: 20, FGM: 8, FGA: 16, MIN: 61 },
          usg: 24.3,
          z: -0.71,
          started: { usage_games: 0, gp: 1, totals: { PTS: 16, FGM: 6, FGA: 10, MIN: 33 }, usg: 27.5, z: 0.12 },
          bench: { usage_games: 0, gp: 1, totals: { PTS: 4, FGM: 2, FGA: 6, MIN: 28 }, usg: 21.1, z: -1.5 },
        },
        {
          ir: null, usage_games: 0,
          team_id: 1,
          start: '2026-10-20',
          end: '2026-10-27',
          current: false,
          games_played: 1,
          totals: { PTS: 10, FGM: 4, FGA: 8, MIN: 20 },
          started: { usg: null, usage_games: 0, z: null, gp: 1, totals: { PTS: 10, FGM: 4, FGA: 8, MIN: 20 } },
          bench: { usg: null, usage_games: 0, z: null, gp: 0, totals: {} },
          unsplit_games: 0,
          usg: 18.0,
          z: 1.25,
        },
      ],
    }
    renderWithProviders(<LeagueHistoryView history={rated} />)
    const table = screen.getByTestId('stint-table')
    const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent)
    expect(heads).toEqual(['Team', 'GP', 'MIN', 'USG%', 'PTS', 'FG%', 'Z'])

    expect(within(table).getByText('30.5')).toBeTruthy()
    expect(within(table).getByText('24.3')).toBeTruthy()
    expect(within(table).getByText('-0.71')).toBeTruthy()
    expect(within(table).getByText('+1.25')).toBeTruthy()

    await user.click(within(table).getByRole('button', { name: /MT/ }))
    expect(within(table).getByText('27.5')).toBeTruthy()
    expect(within(table).getByText('-1.50')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Totals' }))
    expect(within(table).getByText('61')).toBeTruthy()
    // Usage and Z are rates: unchanged in totals.
    expect(within(table).getByText('24.3')).toBeTruthy()

    const names = () => [...table.querySelectorAll('tbody th')].map((th) => th.textContent ?? '')
    await user.click(within(table).getByRole('button', { name: 'Z' }))
    expect(names()[0]).toContain('LA')
  })

  it('leaves minutes, usage and Z blank on lines without them', () => {
    renderWithProviders(<LeagueHistoryView history={history} />)
    const row = screen.getByTestId('stint-table').querySelector('tbody tr')!
    const cells = [...row.querySelectorAll('td')].map((td) => td.textContent)
    expect(cells).toEqual(['2', '–', '–', '10.0', '0.500', '–'])
  })

  it('groups separate periods, pools stats, and sorts by the selected games', async () => {
    const user = userEvent.setup()
    const latest = {
      ...history.stint_stats![0],
      games_played: 3,
      unsplit_games: 1,
      totals: { PTS: 30, FGM: 8, FGA: 16, MIN: 60 },
      usg: 25, usage_games: 1, z: 1,
      started: { gp: 1, totals: { PTS: 16, FGM: 6, FGA: 10, MIN: 30 }, usg: 25, usage_games: 1, z: 1 },
    }
    const otherTeam = {
      ...latest,
      team_id: 1, start: '2026-11-02', end: '2026-11-10', current: false, unsplit_games: 0,
      games_played: 5, totals: { PTS: 90, FGM: 35, FGA: 50 },
      started: { gp: 0, totals: {}, usg: null, usage_games: 0, z: null },
      bench: { gp: 5, totals: { PTS: 90, FGM: 35, FGA: 50 }, usg: null, usage_games: 0, z: null },
    }
    const earlier = {
      ...latest,
      start: '2026-10-25', end: '2026-10-30', current: false, unsplit_games: 0,
      games_played: 3, totals: { PTS: 36, FGM: 3, FGA: 22, MIN: 78 },
      usg: 10, usage_games: 2, z: -0.5,
      started: { gp: 2, totals: { PTS: 28, FGM: 2, FGA: 20, MIN: 62 }, usg: 10, usage_games: 2, z: -0.5 },
      ir: { gp: 1, totals: { PTS: 8, FGM: 1, FGA: 2, MIN: 16 }, usg: null, usage_games: 0, z: null },
      bench: { gp: 0, totals: {}, usg: null, usage_games: 0, z: null },
    }
    renderWithProviders(<LeagueHistoryView history={{ ...history, stint_stats: [latest, otherTeam, earlier] }} />)
    const table = within(screen.getByTestId('stint-table'))
    const rows = () => table.getAllByRole('row').slice(1)
    const cells = (row: HTMLElement) => within(row).getAllByRole('cell').map((td) => td.textContent)
    const group = screen.getByRole('switch', { name: 'Group by team' })

    expect(group).not.toBeChecked()
    expect(rows()).toHaveLength(3)
    await user.click(screen.getByRole('button', { name: 'Started only' }))
    group.focus()
    await user.keyboard(' ')
    expect(group).toBeChecked()
    expect(rows()).toHaveLength(2)
    expect(rows()[0]).toHaveTextContent('2 periods')
    expect(rows()[0]).toHaveTextContent('1 game not split')
    expect(rows()[1]).toHaveTextContent('Nov 2 – Nov 10')
    expect(cells(rows()[0])).toEqual(['3', '30.7', '15.0', '14.7', '0.267', '0.00'])
    expect(cells(rows()[1])[0]).toBe('0')
    await user.click(table.getByRole('button', { name: 'PTS' }))
    expect(rows()[0]).toHaveTextContent('MT')
    const toggle = table.getByRole('button', { name: /MT.*2 periods/ })
    await user.click(toggle)
    const split = rows().slice(1, 4).map(cells)
    expect(table.getByRole('rowheader', { name: 'Bench' })).toBeVisible()
    expect(table.getByRole('rowheader', { name: 'IR' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'All games' }))
    expect(rows()[0]).toHaveTextContent('LA')
    expect(cells(rows()[1])).toEqual(['6', '23.0', '15.0', '11.0', '0.289', '+0.25'])
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(rows().slice(2).map(cells)).toEqual(split)
    await user.click(screen.getByRole('button', { name: 'Totals' }))
    expect(cells(rows()[1])).toEqual(['6', '138', '15.0', '66', '0.289', '+0.25'])
    await user.click(group)
    expect(group).not.toBeChecked()
    expect(rows()).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'All games' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Totals' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('does not guess grouped usage weights or minutes for older data', async () => {
    const user = userEvent.setup()
    const latest = {
      ...history.stint_stats![0],
      totals: { PTS: 20, FGM: 8, FGA: 16, MIN: 60 },
      usg: 25,
    }
    const earlier = { ...latest, start: '2026-10-25', totals: { PTS: 10 }, usg: 15 }
    renderWithProviders(<LeagueHistoryView history={{ ...history, stint_stats: [latest, earlier] }} />)
    await user.click(screen.getByRole('switch', { name: 'Group by team' }))
    const row = within(screen.getByTestId('stint-table')).getAllByRole('row')[1]
    expect(within(row).getAllByRole('cell').map((td) => td.textContent)).toEqual(['4', '–', '–', '7.5', '0.500', '–'])
  })

  it('keeps the moves when the stat lines could not be loaded', () => {
    renderWithProviders(<LeagueHistoryView history={{ ...history, stint_stats: [], stint_stats_ready: false }} />)
    expect(screen.getByText('Stat lines could not be loaded.')).toBeTruthy()
    expect(screen.getByText('Moves, newest first')).toBeTruthy()
    const text = document.body.textContent ?? ''
    expect(text.indexOf('Stat lines could not be loaded.')).toBeLessThan(text.indexOf('Moves, newest first'))
  })
})