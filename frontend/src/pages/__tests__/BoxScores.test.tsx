import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MyTeamProvider } from '../../context/MyTeamContext'
import { renderWithProviders } from '../../test/helpers'
import BoxScores from '../BoxScores'

const board = {
  date: '2026-10-25',
  games: [
    {
      game_id: '100',
      status: 'final',
      status_detail: 'Final',
      start_time: '2026-10-26T02:00:00Z',
      broadcast: 'ESPN',
      venue: 'Delta Center',
      away: {
        team_id: '13', name: 'Los Angeles Lakers', short_name: 'Lakers', abbreviation: 'LAL',
        logo: '', color: '552583', record: '3-1', score: 129, winner: true,
      },
      home: {
        team_id: '26', name: 'Utah Jazz', short_name: 'Jazz', abbreviation: 'UTAH',
        logo: '', color: '002B5C', record: '1-3', score: 117, winner: false,
      },
    },
  ],
}

const box = {
  game_id: '100',
  status: 'final',
  status_detail: 'Final',
  start_time: '2026-10-26T02:00:00Z',
  broadcast: 'ESPN',
  venue: 'Delta Center',
  periods: ['1', '2', '3', '4'],
  away: {
    ...board.games[0].away,
    linescores: ['30', '40', '29', '30'],
    starters: [{
      player_id: '1', name: 'Austin Reaves', jersey: '15', position: 'G', ejected: false, on_court: false,
      min: '34', pts: '28', fg: '10-18', fg3: '3-7', ft: '5-5', reb: '4', ast: '6',
      tov: '2', stl: '1', blk: '0', oreb: '1', dreb: '3', pf: '2', plus_minus: '+12', usg: '24.6%',
    }],
    bench: [],
    did_not_play: [{ player_id: '9', name: 'Sit Out', jersey: '0', position: 'F', reason: "Coach's Decision" }],
    totals: {
      min: '240', pts: '129', fg: '48-90', fg3: '12-30', ft: '21-24', reb: '45', ast: '28',
      tov: '12', stl: '8', blk: '4', oreb: '10', dreb: '35', pf: '18', plus_minus: '', usg: '',
    },
    shooting: {
      fg_pct: '53.3', fg3_pct: '40.0', ft_pct: '87.5',
      points_in_paint: '52', fast_break_points: '14', turnover_points: '11', largest_lead: '16',
    },
  },
  home: {
    ...board.games[0].home,
    linescores: ['28', '30', '31', '28'],
    starters: [],
    bench: [],
    did_not_play: [],
    totals: {
      min: '', pts: '117', fg: '', fg3: '', ft: '', reb: '', ast: '',
      tov: '', stl: '', blk: '', oreb: '', dreb: '', pf: '', plus_minus: '', usg: '',
    },
    shooting: {
      fg_pct: '', fg3_pct: '', ft_pct: '',
      points_in_paint: '', fast_break_points: '', turnover_points: '', largest_lead: '',
    },
  },
}

const valuePlayer = {
  player_id: '1', name: 'Austin Reaves', position: 'G', team_abbr: 'LAL', team_logo: '',
  opponent_abbr: 'UTAH', is_home: false, game_id: '100', game_status: 'final',
  min: '34', pts: '28', reb: '4', ast: '6', stl: '1', blk: '0', tov: '2',
  fg: '10-18', fg3: '3-7', ft: '5-5',   fantasy_team: 'TTP', fantasy_team_name: 'Trust the process',
  lineup_slot: 'SG', started: true,
  stats: { MIN: 34, PTS: 28, REB: 4 },
}

// A second line so the slate has a spread: Reaves is +1 in both categories.
const otherPlayer = {
  ...valuePlayer, player_id: '2', name: 'Bench Guy', min: '12', pts: '4', reb: '2',
  fantasy_team: null, fantasy_team_name: null, lineup_slot: null, started: null,
  stats: { MIN: 12, PTS: 4, REB: 2 },
}

const emptySlateValues = {
  complete: false,
  games_counted: 0,
  categories: [] as string[],
  reverse_categories: [] as string[],
  players: [] as typeof valuePlayer[],
  fantasy_players: {} as Record<string, { fantasy_team: string | null; fantasy_team_name: string | null; lineup_slot?: string | null; started?: boolean | null }>,
}

const values = {
  date: '2026-10-25',
  complete: true,
  games_counted: 1,
  categories: ['PTS', 'REB'],
  reverse_categories: [],
  players: [otherPlayer, valuePlayer],
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return input.url
}

// The season's players list: nobody has played yet, so each night is scored
// against its own players.
const seasonList = { players: [], total_count: 0, page: 1, limit: 1200, has_more: false }

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

type RosterDayStubPlayer = {
  player_id: number
  player_name: string
  pro_team: string
  positions: string[]
  status?: 'played' | 'dnp' | 'scheduled' | 'no_game'
  lineup_slot?: string
  opponent?: string | null
}

function rosterDayResponse(url: string, players: RosterDayStubPlayer[]) {
  if (!url.includes('/roster-day')) return null
  const parsed = new URL(url, 'http://localhost')
  const teamId = Number(parsed.pathname.match(/\/teams\/(\d+)\/roster-day/)?.[1] ?? 0)
  const date = parsed.searchParams.get('date') ?? '2026-10-25'
  return json({
    team_id: teamId,
    date,
    scoring_period_id: 1,
    is_today: false,
    has_games: players.some(p => p.status !== 'no_game'),
    lock_at: null,
    first_date: '2026-10-20',
    last_date: '2027-04-11',
    moves: [],
    players: players.map(p => ({
      player_id: p.player_id,
      player_name: p.player_name,
      positions: p.positions,
      pro_team: p.pro_team,
      lineup_slot: p.lineup_slot ?? 'UTIL',
      opponent: p.opponent ?? null,
      status: p.status ?? 'scheduled',
      stats: null,
      added: false,
      dropped: false,
    })),
  })
}

const finishedLalRosterDay: RosterDayStubPlayer[] = [
  { player_id: 1, player_name: 'Austin Reaves', pro_team: 'LAL', positions: ['G'], status: 'played' },
  { player_id: 9, player_name: 'Sit Out', pro_team: 'LAL', positions: ['F'], status: 'dnp' },
  { player_id: 50, player_name: 'Boston Guy', pro_team: 'BOS', positions: ['SG'], status: 'no_game' },
]

describe('BoxScores', () => {
  beforeEach(() => {
    vi.setSystemTime(new Date('2026-10-25T18:00:00Z'))
    localStorage.clear()
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      if (url.includes('/nba/season')) return json({ start: '2026-10-20', end: '2027-04-11' })
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) {
        const date = new URL(url, 'http://localhost').searchParams.get('date')
        return json({ ...values, date })
      }
      if (url.includes('/nba/scoreboard') && !url.includes('/values')) {
        const date = new URL(url, 'http://localhost').searchParams.get('date')
        return json({ ...board, date })
      }
      if (url.includes('/boxscore')) return json(box)
      return json({}, 404)
    }))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows the newest plays of the last quarter and can filter to scoring', async () => {
    const user = userEvent.setup()
    const withPlays = {
      ...box,
      plays: [
        { id: '1', period: 1, clock: '11:02', text: 'Early layup', team_id: '13', scoring: true, points: 2, away_score: 2, home_score: 0, kind: 'score' },
        { id: '2', period: 4, clock: '0:40', text: 'Collier enters the game', team_id: '26', scoring: false, points: 0, away_score: 97, home_score: 98, kind: 'sub' },
        { id: '3', period: 4, clock: '0:34.6', text: 'Lillard pullup', team_id: '13', scoring: true, points: 3, away_score: 100, home_score: 98, kind: 'score' },
        { id: '4', period: 4, clock: '0:00', text: 'End of the 4th Quarter', team_id: '', scoring: false, points: 0, away_score: 100, home_score: 98, kind: 'period' },
      ],
    }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      if (url.includes('/nba/season')) return json({ start: '2026-10-20', end: '2027-04-11' })
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) return json(values)
      if (url.includes('/nba/scoreboard') && !url.includes('/values')) return json(board)
      if (url.includes('/boxscore')) return json(withPlays)
      return json({}, 404)
    }))
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    await user.click(await screen.findByRole('button', { name: /Final/ }))
    const feed = await screen.findByRole('button', { name: /Play-by-play/ })
    expect(feed).toHaveAttribute('aria-expanded', 'true')
    const section = feed.closest('section')!
    const items = within(section).getAllByRole('listitem').map(item => item.textContent)
    expect(items[0]).toContain('End of the 4th Quarter')
    expect(items[1]).toContain('Lillard pullup')
    expect(items[1]).toContain('+3')
    expect(items[2]).toContain('Collier enters the game')
    expect(within(section).queryByText('Early layup')).not.toBeInTheDocument()
    await user.click(within(section).getByRole('tab', { name: 'Q1' }))
    expect(within(section).getByText('Early layup')).toBeInTheDocument()
    expect(within(section).queryByText('Lillard pullup')).not.toBeInTheDocument()
    await user.click(within(section).getByRole('tab', { name: 'Full' }))
    const full = within(section).getAllByRole('listitem').map(item => item.textContent)
    expect(full).toHaveLength(4)
    expect(full[0]).toContain('End of the 4th Quarter')
    expect(full[3]).toContain('Early layup')
    expect(full[3]).toContain('Q1')
    expect(within(section).getByRole('button', { name: 'All 4' })).toBeInTheDocument()
    expect(within(section).getByRole('button', { name: 'Scoring 2' })).toBeInTheDocument()
    await user.click(within(section).getByRole('tab', { name: 'Q4' }))
    await user.click(within(section).getByRole('button', { name: /Scoring/ }))
    expect(within(section).getByText('Lillard pullup')).toBeInTheDocument()
    expect(within(section).queryByText('Collier enters the game')).not.toBeInTheDocument()
    expect(within(section).queryByText('End of the 4th Quarter')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'No spoilers' }))
    expect(screen.queryByText('Lillard pullup')).not.toBeInTheDocument()
  })

  it('filters plays to my players, sub in and out included, and marks their names', async () => {
    localStorage.setItem('fw:myTeam.id', '8')
    const user = userEvent.setup()
    const withPlays = {
      ...box,
      plays: [
        { id: '1', period: 4, clock: '5:00', text: 'Austin Reaves enters the game for Bench Guy', team_id: '13', scoring: false, points: 0, away_score: 90, home_score: 90, kind: 'sub', athlete_ids: ['1', '2'] },
        { id: '2', period: 4, clock: '4:30', text: 'Lauri Markkanen makes layup', team_id: '26', scoring: true, points: 2, away_score: 90, home_score: 92, kind: 'score', athlete_ids: ['24'] },
        { id: '3', period: 4, clock: '4:00', text: 'Bench Guy makes jumper (Austin Reaves assists)', team_id: '13', scoring: true, points: 2, away_score: 92, home_score: 92, kind: 'score', athlete_ids: ['2', '1'] },
        { id: '4', period: 4, clock: '3:30', text: 'Austin Reaves bad pass', team_id: '13', scoring: false, points: 0, away_score: 92, home_score: 92, kind: 'play' },
      ],
    }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const rosterDay = rosterDayResponse(url, [{ player_id: 1, player_name: 'Austin Reaves', pro_team: 'LAL', positions: ['SG'], status: 'played' }])
      if (rosterDay) return rosterDay
      if (url.includes('/teams')) return json([{ team_id: 8, team_name: "Dor's Injured Team", abbrev: 'DOR' }])
      if (url.includes('/nba/season')) return json({ start: '2026-10-20', end: '2027-04-11' })
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) return json(values)
      if (url.includes('/nba/scoreboard') && !url.includes('/values')) return json(board)
      if (url.includes('/boxscore')) return json(withPlays)
      return json({}, 404)
    }))
    renderWithProviders(<MyTeamProvider><BoxScores /></MyTeamProvider>, { route: '/box-scores?date=2026-10-25' })
    await user.click(await screen.findByRole('button', { name: /Final/ }))
    const feed = await screen.findByRole('button', { name: /Play-by-play/ })
    const section = feed.closest('section')!
    const mineFilter = await within(section).findByRole('button', { name: 'Mine 3' })
    let marks = within(section).getAllByTestId('pbp-mine-name').map(mark => mark.textContent)
    expect(marks).toEqual(['Austin Reaves', 'Austin Reaves', 'Austin Reaves'])
    expect(within(section).getByText('Lauri Markkanen makes layup')).toBeInTheDocument()
    await user.click(mineFilter)
    expect(mineFilter).toHaveAttribute('aria-pressed', 'true')
    expect(within(section).queryByText('Lauri Markkanen makes layup')).not.toBeInTheDocument()
    const items = within(section).getAllByRole('listitem').map(item => item.textContent)
    expect(items).toHaveLength(3)
    expect(items[2]).toContain('enters the game for Bench Guy')
    await user.click(within(section).getByRole('button', { name: /Scoring/ }))
    marks = within(section).getAllByTestId('pbp-mine-name').map(mark => mark.textContent)
    expect(marks).toEqual(['Austin Reaves'])
  })

  it('shows the slate and opens a box score after the game is clicked', async () => {
    const user = userEvent.setup()
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    expect(await screen.findByRole('button', { name: /Final/ })).toBeInTheDocument()
    expect(screen.getAllByText('129').length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: 'Austin Reaves' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Final/ }))
    const table = await screen.findByRole('table', { name: /box score/ })
    expect(within(table).getByRole('link', { name: 'Austin Reaves' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: 'Starters' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: 'USG%' })).toBeInTheDocument()
    expect(within(table).getByText('24.6%')).toBeInTheDocument()
    expect(within(table).queryByText('Started')).not.toBeInTheDocument()
    expect(within(table).queryByText('On court')).not.toBeInTheDocument()
    expect((await screen.findAllByText("Sit Out (Coach's Decision)")).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: /Final/, pressed: true }))
    expect(screen.queryByRole('table', { name: /box score/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Final/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('hides scores while No spoilers is on', async () => {
    const user = userEvent.setup()
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    await user.click(await screen.findByRole('button', { name: /Final/ }))
    expect((await screen.findAllByText('129')).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'No spoilers' }))
    await waitFor(() => {
      expect(screen.queryByText('129')).not.toBeInTheDocument()
      expect(screen.queryByText('+12')).not.toBeInTheDocument()
      expect(screen.queryByText('24.6%')).not.toBeInTheDocument()
      expect(screen.queryByText('10-18')).not.toBeInTheDocument()
      expect(screen.queryByText('53.3')).not.toBeInTheDocument()
      expect(screen.queryByText("Coach's Decision")).not.toBeInTheDocument()
    })
    expect(screen.getAllByLabelText('Score hidden').length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: 'Austin Reaves' }).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Sit Out').length).toBeGreaterThan(0)
  })

  it('shows each line\'s fantasy team and slate z-score', async () => {
    const user = userEvent.setup()
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    await user.click(await screen.findByRole('button', { name: /Final/ }))
    expect(await screen.findByRole('columnheader', { name: 'Z' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Fantasy' })).toBeInTheDocument()
    expect(screen.getAllByText('+1.00').length).toBeGreaterThan(0)
    expect(screen.getAllByTitle('Trust the process').length).toBeGreaterThan(0)
  })

  it('shows the full fantasy team name on tap, and on the lines of the night card', async () => {
    const user = userEvent.setup()
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    // Lines of the night has room for the full name.
    const toggle = await screen.findByRole('button', { name: /Lines of the night/ })
    await user.click(toggle)
    const card = toggle.closest('section')!
    expect(within(card).getByText('Trust the process')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Final/ }))
    // The table shows the abbreviation; a tap swaps in the full name and back.
    const table = await screen.findByRole('table', { name: /box score/ })
    const tag = within(table).getByRole('button', { name: 'TTP: Trust the process' })
    expect(tag).toHaveTextContent('TTP')
    await user.click(tag)
    expect(tag).toHaveTextContent('Trust the process')
    expect(tag).toHaveAttribute('aria-expanded', 'true')
    await user.click(tag)
    expect(tag).toHaveTextContent('TTP')
  })

  it('shows lines of the night once the slate is final', async () => {
    const user = userEvent.setup()
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    const toggle = await screen.findByRole('button', { name: /Lines of the night/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('group', { name: 'Austin Reaves line' })).not.toBeInTheDocument()
    await user.click(toggle)
    const line = within(screen.getByRole('group', { name: 'Austin Reaves line' }))
    expect(line.getByText('PTS').nextElementSibling?.querySelector('.bxs-stat-value')).toHaveTextContent(/^28$/)
    expect(line.getByText('REB').nextElementSibling?.querySelector('.bxs-stat-value')).toHaveTextContent(/^4$/)
    expect(line.getByText('AST').nextElementSibling?.querySelector('.bxs-stat-value')).toHaveTextContent(/^6$/)
  })

  it('lists the top unrostered lines on the free-agent tab', async () => {
    const user = userEvent.setup()
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    const toggle = await screen.findByRole('button', { name: /Lines of the night/ })
    await user.click(toggle)
    const card = toggle.closest('section')!
    expect(within(card).getByText('Austin Reaves')).toBeInTheDocument()
    await user.click(within(card).getByRole('tab', { name: 'FA of the night' }))
    expect(within(card).getByRole('tab', { name: 'FA of the night' })).toHaveAttribute('aria-selected', 'true')
    expect(within(card).getByText('Bench Guy')).toBeInTheDocument()
    expect(within(card).getByText('FA')).toBeInTheDocument()
    expect(within(card).queryByText('Austin Reaves')).not.toBeInTheDocument()
    expect(within(card).queryByText('Trust the process')).not.toBeInTheDocument()
    const line = within(within(card).getByRole('group', { name: 'Bench Guy line' }))
    expect(line.getByText('PTS').nextElementSibling?.querySelector('.bxs-stat-value')).toHaveTextContent(/^4$/)
    expect(line.getByText('REB').nextElementSibling?.querySelector('.bxs-stat-value')).toHaveTextContent(/^2$/)
    expect(line.getByText('AST').nextElementSibling?.querySelector('.bxs-stat-value')).toHaveTextContent(/^6$/)
  })

  it('has no per-game show button in Full box mode', async () => {
    const user = userEvent.setup()
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    await user.click(await screen.findByRole('button', { name: /Final/ }))
    expect((await screen.findAllByText('129')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Show this game' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hide this game again' })).not.toBeInTheDocument()
  })

  it('counts available players during a live game, including the bench at zero minutes, but not DNPs', async () => {
    localStorage.setItem('fw:myTeam.id', '8')
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const rosterDay = rosterDayResponse(url, [
        ...finishedLalRosterDay,
        { player_id: 2, player_name: 'Bench Guy', pro_team: 'LAL', positions: ['G'] },
      ])
      if (rosterDay) return rosterDay
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) {
        return json({
          ...values, complete: false,
          players: [
            { ...valuePlayer, game_status: 'live' },
            { ...otherPlayer, game_status: 'live', on_court: false, min: '0', stats: { MIN: 0 } },
          ],
        })
      }
      if (url.includes('/nba/scoreboard')) {
        return json({ ...board, games: [{ ...board.games[0], status: 'live', status_detail: 'Q3 4:12' }] })
      }
      if (url.includes('/teams')) return json([{ team_id: 8, team_name: 'My team' }])
      return json({}, 404)
    }))
    renderWithProviders(<MyTeamProvider><BoxScores /></MyTeamProvider>, { route: '/box-scores?date=2026-10-25' })
    await screen.findByRole('button', { name: /2 from your team/ })
    expect(screen.queryByRole('button', { name: /3 from your team/ })).not.toBeInTheDocument()
  })

  it('shows lines of the night from the first started game, on the lines so far', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) {
        return json({
          ...values,
          date,
          complete: false,
          players: [
            { ...valuePlayer, game_status: 'live', on_court: true },
            { ...otherPlayer, game_status: 'live', on_court: false },
          ],
        })
      }
      if (url.includes('/nba/scoreboard')) {
        return json({ ...board, date, games: [{ ...board.games[0], status: 'live', status_detail: 'Q3 4:12' }] })
      }
      if (url.includes('/boxscore')) return json({ ...box, status: 'live' })
      return json({}, 404)
    }))
    const user = userEvent.setup()
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    const toggle = await screen.findByRole('button', { name: /Lines of the night/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    const card = toggle.closest('section')!
    expect(within(card).getByText('Top 5 by z-score across games played so far')).toBeInTheDocument()
    const austin = within(card).getByRole('link', { name: 'Austin Reaves' }).closest('li')!
    const line = within(within(austin).getByRole('group', { name: 'Austin Reaves line' }))
    expect(line.getByText('PTS').nextElementSibling?.querySelector('.bxs-stat-value')).toHaveTextContent(/^28$/)
    expect(within(austin).getByText('Live')).toBeInTheDocument()
    expect(within(austin).getByText('On the court')).toBeInTheDocument()
    expect(within(austin).getByText('Live').compareDocumentPosition(within(austin).getByText('On the court')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await user.click(within(card).getByRole('tab', { name: 'FA of the night' }))
    expect(within(card).getByText('Top 5 unrostered so far, by z-score')).toBeInTheDocument()
    const bench = within(card).getByRole('link', { name: 'Bench Guy' }).closest('li')!
    expect(within(bench).getByText('Live')).toBeInTheDocument()
    expect(within(bench).queryByText('On the court')).not.toBeInTheDocument()
  })

  it('splits a live box by who is on the court and marks fouls and ejections', async () => {
    const user = userEvent.setup()
    const onFloor = {
      ...box.away.starters[0], on_court: true, pf: '2',
    }
    const sat = {
      ...box.away.starters[0],
      player_id: '4', name: 'Giannis Antetokounmpo', on_court: false, pf: '6', ejected: false,
    }
    const tossed = {
      ...box.away.starters[0],
      player_id: '5', name: 'Tossed Out', on_court: true, pf: '2', ejected: true,
    }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) return json({ ...values, date, complete: false })
      if (url.includes('/nba/scoreboard')) {
        return json({ ...board, date, games: [{ ...board.games[0], status: 'live', status_detail: 'Q3 4:12' }] })
      }
      if (url.includes('/boxscore')) {
        return json({
          ...box,
          status: 'live',
          status_detail: 'Q3 4:12',
          away: { ...box.away, starters: [onFloor, sat], bench: [tossed] },
        })
      }
      return json({}, 404)
    }))
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    await user.click(await screen.findByRole('button', { name: /Q3/ }))
    const table = await screen.findByRole('table', { name: /box score/ })
    expect(within(table).getByRole('columnheader', { name: 'On the court' })).toBeInTheDocument()
    expect(within(table).queryByRole('columnheader', { name: 'Starters' })).not.toBeInTheDocument()
    const headers = within(table).getAllByRole('columnheader').map(header => header.textContent)
    const onCourtAt = headers.indexOf('On the court')
    const benchAt = headers.indexOf('Bench')
    expect(onCourtAt).toBeGreaterThanOrEqual(0)
    expect(benchAt).toBeGreaterThan(onCourtAt)
    expect(within(table).queryByText('On court')).not.toBeInTheDocument()
    expect(within(table).getAllByTitle('On court')).toHaveLength(2)
    const nameCell = within(table).getByRole('link', { name: 'Austin Reaves' }).closest('th')
    expect(nameCell).toHaveClass('sticky')
    expect(nameCell).toHaveTextContent('Austin Reaves')
    expect(nameCell).toHaveTextContent('15')
    expect(nameCell).toHaveTextContent('G')
    expect(within(table).getByRole('link', { name: 'Austin Reaves' }).parentElement?.previousElementSibling).toHaveTextContent('15')
    expect(nameCell).not.toHaveTextContent('Started')
    expect(nameCell).toHaveClass('bg-surface')
    const photoCell = nameCell?.previousElementSibling
    expect(photoCell).not.toHaveClass('sticky')
    expect(photoCell?.querySelector('img')).toBeTruthy()
    const onCourtCell = photoCell?.previousElementSibling
    expect(onCourtCell).not.toHaveClass('sticky')
    expect(onCourtCell?.querySelector('[title="On court"]')).toBeTruthy()
    expect(nameCell?.nextElementSibling).not.toHaveClass('sticky')
    expect(nameCell?.nextElementSibling).toHaveTextContent('Started')
    const started = within(table).getAllByTitle('Starting five').map(mark => mark.closest('tr')?.querySelector('a')?.textContent)
    expect(started).toEqual(['Austin Reaves', 'Giannis Antetokounmpo'])
    const longName = within(table).getByRole('link', { name: 'Giannis Antetokounmpo' })
    expect(longName.parentElement).toHaveClass('max-w-[38vw]', 'whitespace-normal', 'sm:whitespace-nowrap')
    expect(longName.closest('th')).not.toHaveTextContent('Started')
    expect(longName.closest('th')).toHaveClass('bg-surface')
    expect(within(table).getByRole('link', { name: 'Austin Reaves' }).parentElement).toHaveClass('whitespace-nowrap')
    expect(within(table).getByRole('link', { name: 'Austin Reaves' }).parentElement).not.toHaveClass('max-w-[38vw]')
    expect(within(table).getByText('Fouled out')).toBeInTheDocument()
    expect(within(table).getByText('Ejected')).toBeInTheDocument()
    expect(within(table).getByTitle('Fouled out')).toHaveTextContent('6')
    const names = within(table).getAllByRole('row').map(row => within(row).queryByRole('link')?.textContent).filter(Boolean)
    expect(names).toEqual(['Austin Reaves', 'Tossed Out', 'Giannis Antetokounmpo'])
  })

  it('reveals a single game while No spoilers is on', async () => {
    const user = userEvent.setup()
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    await user.click(await screen.findByRole('button', { name: /Final/ }))
    expect((await screen.findAllByText('129')).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'No spoilers' }))
    await waitFor(() => expect(screen.queryByText('129')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Lines of the night/ })).toHaveAttribute('aria-expanded', 'false')
    await user.click(screen.getByRole('button', { name: 'Show this game' }))
    expect((await screen.findAllByText('129')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('10-18').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Hide this game again' }))
    await waitFor(() => expect(screen.queryByText('129')).not.toBeInTheDocument())
  })

  it('lists both rosters and a countdown before tip', async () => {
    const user = userEvent.setup()
    const scheduled = {
      ...board.games[0],
      game_id: '200',
      status: 'scheduled',
      status_detail: '7:00 PM EDT',
      start_time: '2099-01-01T00:00:00Z',
      away: { ...board.games[0].away, score: null, winner: false },
      home: { ...board.games[0].home, score: null, winner: false },
    }
    const blank = {
      linescores: [], starters: [], bench: [], did_not_play: [],
      totals: { min: '', pts: '', fg: '', fg3: '', ft: '', reb: '', ast: '', tov: '', stl: '', blk: '', oreb: '', dreb: '', pf: '', plus_minus: '', usg: '' },
      shooting: { fg_pct: '', fg3_pct: '', ft_pct: '', points_in_paint: '', fast_break_points: '', turnover_points: '', largest_lead: '' },
    }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      if (url.includes('/depthchart')) {
        const teamId = url.match(/nba-teams\/(\d+)/)?.[1]
        const athletes = teamId === '26'
          ? [{ id: '24', display_name: 'Lauri Markkanen', short_name: 'L. Markkanen' }]
          : [
            { id: '23', display_name: 'LeBron James', short_name: 'L. James' },
            { id: '99', display_name: 'Allonzo Trier', short_name: 'A. Trier' },
          ]
        const position = teamId === '26' ? 'PF' : 'SF'
        return json({
          team_id: teamId, team_name: '', team_abbreviation: '', team_logo: '', record: '',
          positions: [{ abbreviation: position, display_name: position, players: athletes }],
        })
      }
      if (url.includes('/players')) {
        return json({
          players: [
            { player_name: 'LeBron James', pro_team: 'LAL', positions: ['SF'], team_id: 8, status: 'ONTEAM', player_id: 23, fantasy_team_name: "Dor's Injured Team", stats: { gp: 0, minutes: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, three_pm: 0, fg_percentage: 0, ft_percentage: 0, fgm: 0, fga: 0, ftm: 0, fta: 0 } },
            { player_name: 'Lauri Markkanen', pro_team: 'UTA', positions: ['PF'], team_id: 0, status: 'FREEAGENT', player_id: 24, fantasy_team_name: null, stats: { gp: 0, minutes: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, three_pm: 0, fg_percentage: 0, ft_percentage: 0, fgm: 0, fga: 0, ftm: 0, fta: 0 } },
            { player_name: 'Allonzo Trier', pro_team: 'LAL', positions: ['SG'], team_id: 0, status: 'FREEAGENT', player_id: 99, fantasy_team_name: null, stats: { gp: 0, minutes: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, three_pm: 0, fg_percentage: 0, ft_percentage: 0, fgm: 0, fga: 0, ftm: 0, fta: 0 } },
          ],
          total_count: 3, page: 1, limit: 1200, has_more: false,
        })
      }
      if (url.includes('/teams')) {
        return json([{ team_id: 8, team_name: "Dor's Injured Team", abbrev: 'DOR' }])
      }
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) return json({ ...emptySlateValues, date })
      if (url.includes('/nba/scoreboard')) return json({ date, games: [scheduled] })
      if (url.includes('/boxscore')) {
        return json({ ...scheduled, periods: [], away: { ...scheduled.away, ...blank }, home: { ...scheduled.home, ...blank } })
      }
      return json({}, 404)
    }))
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    const card = await screen.findByRole('button', { name: /LAL/ })
    expect(screen.queryByRole('link', { name: 'LeBron James' })).not.toBeInTheDocument()
    await user.click(card)
    expect(await screen.findByRole('link', { name: 'LeBron James' })).toBeInTheDocument()
    const rosteredOnly = screen.getByRole('switch', { name: 'Rostered players only' })
    expect(rosteredOnly).not.toBeChecked()
    expect(screen.getByRole('link', { name: 'Lauri Markkanen' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Allonzo Trier' })).toBeInTheDocument()
    expect(screen.getAllByTitle('Free agent that night').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: "DOR: Dor's Injured Team" })).toBeInTheDocument()
    await user.click(rosteredOnly)
    expect(rosteredOnly).toBeChecked()
    expect(screen.queryByRole('link', { name: 'Lauri Markkanen' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Allonzo Trier' })).not.toBeInTheDocument()
    expect(screen.queryByTitle('Free agent that night')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'LeBron James' })).toBeInTheDocument()
    expect(screen.getByText('No rostered players.')).toBeInTheDocument()
    expect(screen.getByText('Starts in')).toBeInTheDocument()
    expect(screen.getByText(/\d+d \d{2}:\d{2}:\d{2}/)).toBeInTheDocument()
    expect(screen.queryByText('The box score is not available yet.')).not.toBeInTheDocument()
    expect(screen.queryByRole('tablist', { name: 'Team' })).not.toBeInTheDocument()
  })

  it('shows the spread and total in the open game, only before tip', async () => {
    const user = userEvent.setup()
    const upcoming = {
      ...board.games[0], game_id: '200', status: 'scheduled', status_detail: '7:00 PM EDT', start_time: '2099-01-01T00:00:00Z',
      away: { ...board.games[0].away, score: null, winner: false },
      home: { ...board.games[0].home, score: null, winner: false },
      odds: { home_spread: 7.5, total: 226.5 },
    }
    const blank = { linescores: [], starters: [], bench: [], did_not_play: [], totals: box.home.totals, shooting: box.home.shooting }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      if (url.includes('/nba/scoreboard/values')) return json({ ...emptySlateValues, date })
      if (url.includes('/nba/scoreboard')) return json({ date, games: [{ ...board.games[0], odds: null }, upcoming] })
      if (url.includes('/games/200/boxscore')) {
        return json({ ...upcoming, odds: undefined, periods: [], away: { ...upcoming.away, ...blank }, home: { ...upcoming.home, ...blank } })
      }
      if (url.includes('/boxscore')) return json(box)
      if (url.includes('/players')) return json(seasonList)
      return json({}, 404)
    }))
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    await user.click(await screen.findByRole('button', { name: /^(?!Final).*LAL at UTAH/ }))
    expect(await screen.findByRole('group', { name: 'Betting lines' })).toHaveTextContent('Spread LAL -7.5Total 226.5')

    await user.click(screen.getByRole('button', { name: /LAL 129/ }))
    await screen.findByRole('tablist', { name: 'Team' })
    expect(screen.queryByRole('group', { name: 'Betting lines' })).not.toBeInTheDocument()
  })

  it('counts my players on each card and highlights them before tip and in the box', async () => {
    localStorage.setItem('fw:myTeam.id', '8')
    const user = userEvent.setup()
    const stats = { gp: 1, minutes: 30, pts: 20, reb: 4, ast: 4, stl: 1, blk: 0, three_pm: 2, fg_percentage: 0.5, ft_percentage: 0.8, fgm: 8, fga: 16, ftm: 4, fta: 5 }
    const scheduled = {
      ...board.games[0],
      game_id: '200',
      status: 'scheduled' as const,
      status_detail: '7:00 PM EDT',
      start_time: '2099-01-01T00:00:00Z',
      away: { ...board.games[0].away, score: null, winner: false },
      home: { ...board.games[0].home, score: null, winner: false },
    }
    const blank = {
      linescores: [], starters: [], bench: [], did_not_play: [],
      totals: { min: '', pts: '', fg: '', fg3: '', ft: '', reb: '', ast: '', tov: '', stl: '', blk: '', oreb: '', dreb: '', pf: '', plus_minus: '', usg: '' },
      shooting: { fg_pct: '', fg3_pct: '', ft_pct: '', points_in_paint: '', fast_break_points: '', turnover_points: '', largest_lead: '' },
    }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      const rosterDay = rosterDayResponse(url, [
        { player_id: 23, player_name: 'LeBron James', pro_team: 'LAL', positions: ['SF'], status: 'scheduled' },
        { player_id: 50, player_name: 'Boston Guy', pro_team: 'BOS', positions: ['SG'], status: 'no_game' },
      ])
      if (rosterDay) return rosterDay
      if (url.includes('/depthchart')) {
        const teamId = url.match(/nba-teams\/(\d+)/)?.[1]
        const athletes = teamId === '26'
          ? [{ id: '24', display_name: 'Lauri Markkanen', short_name: 'L. Markkanen' }]
          : [{ id: '23', display_name: 'LeBron James', short_name: 'L. James' }]
        return json({
          team_id: teamId, team_name: '', team_abbreviation: '', team_logo: '', record: '',
          positions: [{ abbreviation: 'SF', display_name: 'SF', players: athletes }],
        })
      }
      if (url.includes('/players')) {
        return json({
          players: [
            { player_name: 'LeBron James', pro_team: 'LAL', positions: ['SF'], team_id: 8, status: 'ONTEAM', player_id: 23, fantasy_team_name: "Dor's Injured Team", stats },
            { player_name: 'Lauri Markkanen', pro_team: 'UTA', positions: ['PF'], team_id: 0, status: 'FREEAGENT', player_id: 24, fantasy_team_name: null, stats },
          ],
          total_count: 2, page: 1, limit: 1200, has_more: false,
        })
      }
      if (url.includes('/teams')) return json([{ team_id: 8, team_name: "Dor's Injured Team", abbrev: 'DOR' }])
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) return json({ ...emptySlateValues, date })
      if (url.includes('/nba/scoreboard')) return json({ date, games: [scheduled] })
      if (url.includes('/boxscore')) return json({ ...scheduled, periods: [], away: { ...scheduled.away, ...blank }, home: { ...scheduled.home, ...blank } })
      return json({}, 404)
    }))
    renderWithProviders(<MyTeamProvider><BoxScores /></MyTeamProvider>, { route: '/box-scores?date=2026-10-25' })
    const card = await screen.findByRole('button', { name: /1 from your team/ })
    expect(screen.queryByRole('button', { name: /2 from your team/ })).not.toBeInTheDocument()
    await user.click(card)
    expect(screen.getByRole('button', { name: /My players/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: /1 yet to play/ })).toBeInTheDocument()
    await waitFor(() => {
      const highlighted = screen.getAllByRole('link', { name: 'LeBron James' })
        .map(link => link.closest('li'))
        .find(item => item?.hasAttribute('data-mine'))
      expect(highlighted).toHaveTextContent('My team')
    })
    expect(screen.getByRole('link', { name: 'Lauri Markkanen' })).toBeInTheDocument()
    expect(screen.getAllByTitle('Free agent that night').length).toBeGreaterThan(0)
  })

  it('counts everyone on a future slate without an official report, using the current roster', async () => {
    localStorage.setItem('fw:myTeam.id', '8')
    const scheduled = {
      ...board.games[0],
      game_id: '200',
      status: 'scheduled' as const,
      status_detail: '7:00 PM EDT',
      start_time: '2099-01-01T00:00:00Z',
      away: { ...board.games[0].away, score: null, winner: false },
      home: { ...board.games[0].home, score: null, winner: false },
    }
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      const rosterDay = rosterDayResponse(url, [
        { player_id: 23, player_name: 'LeBron James', pro_team: 'LAL', positions: ['SF'], status: 'no_game' },
        { player_id: 24, player_name: 'Lauri Markkanen', pro_team: 'UTA', positions: ['PF'], status: 'no_game' },
      ])
      if (rosterDay) return date ? json({}, 400) : rosterDay
      if (url.includes('/injuries/badges')) {
        return json({ date, badges: [
          { player: 'LeBron James', team: 'LAL', status: 'Out', source: 'espn', reason: 'no_report' },
        ] })
      }
      if (url.includes('/players')) return json({ players: [], total_count: 0, page: 1, limit: 1200, has_more: false })
      if (url.includes('/teams')) return json([{ team_id: 8, team_name: "Dor's Injured Team", abbrev: 'DOR' }])
      if (url.includes('/nba/scoreboard/values')) return json({ ...emptySlateValues, date })
      if (url.includes('/nba/scoreboard')) return json({ date, games: [scheduled] })
      return json({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MyTeamProvider><BoxScores /></MyTeamProvider>, { route: '/box-scores?date=2026-10-26' })
    await screen.findByRole('button', { name: /2 from your team/ })
    const requests = fetchMock.mock.calls.map(([input]) => requestUrl(input))
    expect(requests.some(url => url.includes('/injuries/badges?date=2026-10-26'))).toBe(true)
    expect(requests.some(url => url.includes('/depthchart'))).toBe(false)
  })

  it('hides players who are out before tip and shows a lesser injury', async () => {
    localStorage.setItem('fw:myTeam.id', '8')
    const user = userEvent.setup()
    const stats = { gp: 1, minutes: 30, pts: 20, reb: 4, ast: 4, stl: 1, blk: 0, three_pm: 2, fg_percentage: 0.5, ft_percentage: 0.8, fgm: 8, fga: 16, ftm: 4, fta: 5 }
    const scheduled = {
      ...board.games[0],
      game_id: '200',
      status: 'scheduled' as const,
      status_detail: '7:00 PM EDT',
      start_time: '2099-01-01T00:00:00Z',
      away: { ...board.games[0].away, score: null, winner: false },
      home: { ...board.games[0].home, score: null, winner: false },
    }
    const blank = {
      linescores: [], starters: [], bench: [], did_not_play: [],
      totals: { min: '', pts: '', fg: '', fg3: '', ft: '', reb: '', ast: '', tov: '', stl: '', blk: '', oreb: '', dreb: '', pf: '', plus_minus: '', usg: '' },
      shooting: { fg_pct: '', fg3_pct: '', ft_pct: '', points_in_paint: '', fast_break_points: '', turnover_points: '', largest_lead: '' },
    }
    const roster = [
      { player_name: 'LeBron James', pro_team: 'LAL', positions: ['SF'], team_id: 8, status: 'ONTEAM', player_id: 23, fantasy_team_name: "Dor's Injured Team", stats },
      { player_name: 'Anthony Davis', pro_team: 'LAL', positions: ['PF'], team_id: 8, status: 'ONTEAM', player_id: 3, fantasy_team_name: "Dor's Injured Team", stats },
    ]
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      const rosterDay = rosterDayResponse(url, roster.map(p => ({
        player_id: p.player_id,
        player_name: p.player_name,
        pro_team: p.pro_team,
        positions: p.positions,
        status: 'scheduled' as const,
      })))
      if (rosterDay) return rosterDay
      if (url.includes('/injuries/badges')) {
        return json({ date, badges: [
          { player: 'LeBron James', team: 'Los Angeles Lakers', status: 'Questionable', source: 'report' },
          { player: 'Anthony Davis', team: 'Los Angeles Lakers', status: 'Out', source: 'report' },
        ] })
      }
      if (url.includes('/depthchart')) {
        const teamId = url.match(/nba-teams\/(\d+)/)?.[1]
        const athletes = teamId === '13'
          ? [
            { id: '23', display_name: 'LeBron James', short_name: 'L. James', injury: { status: 'Questionable' } },
            { id: '3', display_name: 'Anthony Davis', short_name: 'A. Davis', injury: { status: 'Out' } },
          ]
          : []
        return json({
          team_id: teamId, team_name: '', team_abbreviation: '', team_logo: '', record: '',
          positions: [{ abbreviation: 'SF', display_name: 'SF', players: athletes }],
        })
      }
      if (url.includes('/players')) {
        return json({ players: roster, total_count: roster.length, page: 1, limit: 1200, has_more: false })
      }
      if (url.includes('/teams')) return json([{ team_id: 8, team_name: "Dor's Injured Team", abbrev: 'DOR' }])
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) return json({ ...emptySlateValues, date })
      if (url.includes('/nba/scoreboard')) return json({ date, games: [scheduled] })
      if (url.includes('/boxscore')) return json({ ...scheduled, periods: [], away: { ...scheduled.away, ...blank }, home: { ...scheduled.home, ...blank } })
      return json({}, 404)
    }))
    renderWithProviders(<MyTeamProvider><BoxScores /></MyTeamProvider>, { route: '/box-scores?date=2026-10-25' })
    const card = await screen.findByRole('button', { name: /1 from your team/ })
    expect(screen.queryByRole('button', { name: /2 from your team/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /1 yet to play/ })).toBeInTheDocument()
    await user.click(card)
    expect(await screen.findByRole('link', { name: 'LeBron James' })).toBeInTheDocument()
    expect(screen.getByText('Questionable')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Anthony Davis' })).not.toBeInTheDocument()
    expect(screen.queryByText('Out')).not.toBeInTheDocument()
  })

  it('highlights my players in a finished box, including who did not play', async () => {
    localStorage.setItem('fw:myTeam.id', '8')
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      const rosterDay = rosterDayResponse(url, finishedLalRosterDay)
      if (rosterDay) return rosterDay
      if (url.includes('/teams')) return json([{ team_id: 8, team_name: "Dor's Injured Team", abbrev: 'DOR' }])
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) return json({ ...values, date })
      if (url.includes('/nba/scoreboard') && !url.includes('/values')) return json({ ...board, date })
      if (url.includes('/boxscore')) return json(box)
      return json({}, 404)
    }))
    renderWithProviders(<MyTeamProvider><BoxScores /></MyTeamProvider>, { route: '/box-scores?date=2026-10-25' })
    const card = await screen.findByRole('button', { name: /1 from your team/ })
    expect(screen.queryByRole('button', { name: /2 from your team/ })).not.toBeInTheDocument()
    await user.click(card)
    const table = await screen.findByRole('table', { name: /box score/ })
    expect(within(table).getByRole('link', { name: 'Austin Reaves' }).closest('tr')).toHaveClass('bg-tint-blue')
    expect(screen.getAllByText("Sit Out (Coach's Decision)").some(item => item.parentElement?.classList.contains('bg-chip-blue'))).toBe(true)
    await user.click(screen.getByRole('button', { name: 'No spoilers' }))
    const hidden = await screen.findAllByRole('link', { name: 'Austin Reaves' })
    expect(hidden.map(link => link.closest('li')).find(item => item?.classList.contains('bg-tint-blue'))).toBeTruthy()
  })

  it('hides finished lines in My players while No spoilers is on', async () => {
    localStorage.setItem('fw:myTeam.id', '8')
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      const rosterDay = rosterDayResponse(url, finishedLalRosterDay)
      if (rosterDay) return rosterDay
      if (url.includes('/teams')) return json([{ team_id: 8, team_name: "Dor's Injured Team", abbrev: 'DOR' }])
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) return json({ ...values, date })
      if (url.includes('/nba/scoreboard') && !url.includes('/values')) return json({ ...board, date })
      if (url.includes('/boxscore')) return json(box)
      return json({}, 404)
    }))
    renderWithProviders(<MyTeamProvider><BoxScores /></MyTeamProvider>, { route: '/box-scores?date=2026-10-25' })
    const toggleFirst = await screen.findByRole('button', { name: /My players/ })
    expect(toggleFirst).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggleFirst)
    const section = screen.getByRole('region', { name: 'My players' })
    expect(within(section).getByRole('heading', { name: 'Finished' })).toBeInTheDocument()
    expect(within(section).getByRole('button', { name: /LAL 129 @ UTAH 117/ })).toBeInTheDocument()
    expect(within(section).queryByRole('heading', { name: 'Playing' })).not.toBeInTheDocument()
    expect(within(section).queryByText('Boston Guy')).not.toBeInTheDocument()
    const austinLine = await within(section).findByRole('group', { name: 'Austin Reaves line' })
    expect(within(austinLine).getByText('28')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'No spoilers' }))
    const toggle = screen.getByRole('button', { name: /My players/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveTextContent('Contains spoilers')
    await user.click(toggle)
    const opened = screen.getByRole('region', { name: 'My players' })
    expect(within(opened).getAllByText('Stats hidden').length).toBeGreaterThan(0)
    expect(within(opened).queryByText('28')).not.toBeInTheDocument()
    expect(within(opened).queryByRole('button', { name: /129/ })).not.toBeInTheDocument()
    expect(within(opened).getByRole('button', { name: /LAL @ UTAH · Final/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show results' }))
    const austinLineShown = await within(opened).findByRole('group', { name: 'Austin Reaves line' })
    expect(within(austinLineShown).getByText('28')).toBeInTheDocument()
    expect(within(opened).getByRole('button', { name: /LAL 129 @ UTAH 117/ })).toBeInTheDocument()
    expect(within(opened).getByText("Did not play · Coach's Decision")).toBeInTheDocument()
    expect(within(opened).getByRole('link', { name: 'Sit Out' })).toBeInTheDocument()
  })

  it('starts each My players game open and collapses it from the matchup', async () => {
    localStorage.setItem('fw:myTeam.id', '8')
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      const rosterDay = rosterDayResponse(url, finishedLalRosterDay)
      if (rosterDay) return rosterDay
      if (url.includes('/teams')) return json([{ team_id: 8, team_name: "Dor's Injured Team", abbrev: 'DOR' }])
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) return json({ ...values, date })
      if (url.includes('/nba/scoreboard') && !url.includes('/values')) return json({ ...board, date })
      if (url.includes('/boxscore')) return json(box)
      return json({}, 404)
    }))
    renderWithProviders(<MyTeamProvider><BoxScores /></MyTeamProvider>, { route: '/box-scores?date=2026-10-25' })
    await user.click(await screen.findByRole('button', { name: /My players/ }))
    const section = screen.getByRole('region', { name: 'My players' })
    const game = within(section).getByRole('button', { name: /LAL 129 @ UTAH 117/ })
    expect(game).toHaveAttribute('aria-expanded', 'true')
    expect(await within(section).findByRole('group', { name: 'Austin Reaves line' })).toBeInTheDocument()
    expect(within(section).getByRole('button', { name: 'Open LAL @ UTAH box' })).toBeInTheDocument()
    await user.click(game)
    expect(game).toHaveAttribute('aria-expanded', 'false')
    expect(game).toHaveTextContent('2 players · Austin Reaves, Sit Out')
    expect(within(section).queryByRole('group', { name: 'Austin Reaves line' })).not.toBeInTheDocument()
    expect(within(section).queryByRole('link', { name: 'Austin Reaves' })).not.toBeInTheDocument()
    await user.click(game)
    expect(game).toHaveAttribute('aria-expanded', 'true')
    expect(await within(section).findByRole('group', { name: 'Austin Reaves line' })).toBeInTheDocument()
  })

  it('opens a live my-players play feed beside the roster on desktop', async () => {
    localStorage.setItem('fw:myTeam.id', '8')
    const user = userEvent.setup()
    const liveBox = {
      ...box,
      status: 'live',
      status_detail: 'Q3 4:12',
      away: {
        ...box.away,
        bench: [{
          player_id: '2', name: 'Bench Guy', jersey: '2', position: 'G', ejected: false, on_court: false,
          min: '12', pts: '4', fg: '2-4', fg3: '0-1', ft: '0-0', reb: '2', ast: '1',
          tov: '0', stl: '0', blk: '0', oreb: '0', dreb: '2', pf: '1', plus_minus: '+2', usg: '12.0%',
        }],
      },
      plays: [
        { id: '1', period: 3, clock: '5:00', text: 'Austin Reaves misses jumper', team_id: '13', scoring: false, points: 0, away_score: 70, home_score: 68, kind: 'play', athlete_ids: ['1'] },
        { id: '2', period: 3, clock: '4:40', text: 'Austin Reaves shooting foul', team_id: '13', scoring: false, points: 0, away_score: 70, home_score: 68, kind: 'play', athlete_ids: ['1'] },
        { id: '3', period: 3, clock: '4:12', text: 'Austin Reaves makes layup', team_id: '13', scoring: true, points: 2, away_score: 72, home_score: 68, kind: 'score', athlete_ids: ['1'] },
        { id: '4', period: 3, clock: '4:00', text: 'Austin Reaves enters the game for Bench Guy', team_id: '13', scoring: false, points: 0, away_score: 72, home_score: 68, kind: 'sub', athlete_ids: ['1', '2'] },
        { id: '5', period: 3, clock: '3:50', text: 'Lauri Markkanen makes layup', team_id: '26', scoring: true, points: 2, away_score: 72, home_score: 70, kind: 'score', athlete_ids: ['24'] },
        { id: '6', period: 3, clock: '3:40', text: 'Bench Guy makes dunk', team_id: '13', scoring: true, points: 2, away_score: 74, home_score: 70, kind: 'score', athlete_ids: ['2'] },
      ],
    }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      const rosterDay = rosterDayResponse(url, [
        { player_id: 1, player_name: 'Austin Reaves', pro_team: 'LAL', positions: ['SG'], status: 'played' },
        { player_id: 2, player_name: 'Bench Guy', pro_team: 'LAL', positions: ['G'], status: 'played' },
      ])
      if (rosterDay) return rosterDay
      if (url.includes('/teams')) return json([{ team_id: 8, team_name: "Dor's Injured Team", abbrev: 'DOR' }])
      if (url.includes('/nba/season')) return json({ start: '2026-10-20', end: '2027-04-11' })
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) {
        return json({ ...values, date, complete: false, players: [{ ...valuePlayer, game_status: 'live' }] })
      }
      if (url.includes('/nba/scoreboard') && !url.includes('/values')) {
        return json({ ...board, date, games: [{ ...board.games[0], status: 'live', status_detail: 'Q3 4:12' }] })
      }
      if (url.includes('/boxscore')) return json(liveBox)
      return json({}, 404)
    }))
    renderWithProviders(<MyTeamProvider><BoxScores /></MyTeamProvider>, { route: '/box-scores?date=2026-10-25' })
    const mine = await screen.findByRole('region', { name: 'My players' })
    const header = within(mine).getByRole('button', { name: /My players/ })
    expect(header).toHaveAttribute('aria-expanded', 'false')
    const livePlays = await within(mine).findByRole('button', { name: 'Live plays' })
    expect(within(mine).queryByText('Austin Reaves makes layup')).not.toBeInTheDocument()
    await user.click(livePlays)
    expect(header).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('dialog', { name: 'Live plays' })).not.toBeInTheDocument()
    expect(within(mine).queryByRole('button', { name: 'Live plays' })).not.toBeInTheDocument()
    const feed = await within(mine).findByRole('region', { name: 'Live plays' })
    await within(feed).findByText('makes layup')
    expect(within(mine).getByRole('heading', { name: 'Playing' })).toBeInTheDocument()
    const playText = () => within(feed).getAllByRole('listitem').map(item => item.textContent ?? '')
    expect(playText().some(text => text.includes('makes layup'))).toBe(true)
    expect(playText().some(text => text.includes('misses jumper'))).toBe(true)
    expect(playText().some(text => text.includes('shooting foul'))).toBe(true)
    expect(playText().some(text => text.includes('enters the game for Bench Guy'))).toBe(true)
    expect(playText().some(text => text.includes('Lauri Markkanen'))).toBe(false)
    expect(playText()[0]).toContain('Bench Guy makes dunk')
    expect(playText()[1]).toContain('enters the game for Bench Guy')
    expect(playText()[2]).toContain('makes layup')
    expect(playText()[3]).toContain('shooting foul')
    expect(playText()[4]).toContain('misses jumper')
    expect(within(feed).queryByRole('button', { name: 'Filters' })).not.toBeInTheDocument()
    expect(within(feed).queryByRole('checkbox', { name: 'Make' })).not.toBeInTheDocument()
    await user.click(within(feed).getByRole('button', { name: 'Event type: All types' }))
    const types = await within(feed).findByRole('group', { name: 'Event type' })
    expect(within(types).getByRole('checkbox', { name: 'Make' })).toBeChecked()
    expect(within(types).getByRole('checkbox', { name: 'Miss' })).toBeChecked()
    expect(within(types).getByRole('checkbox', { name: 'Foul' })).toBeChecked()
    expect(within(types).getByRole('checkbox', { name: 'Sub' })).toBeChecked()
    await user.click(within(types).getByRole('checkbox', { name: 'Miss' }))
    await user.click(within(types).getByRole('checkbox', { name: 'Foul' }))
    await user.click(within(types).getByRole('checkbox', { name: 'Sub' }))
    expect(playText().some(text => text.includes('makes layup'))).toBe(true)
    expect(playText().some(text => text.includes('misses jumper'))).toBe(false)
    expect(within(feed).getByRole('button', { name: 'Event type: Make' })).toBeInTheDocument()
    await user.click(within(feed).getByRole('button', { name: 'Game: All games' }))
    const games = await within(feed).findByRole('group', { name: 'Game' })
    expect(within(games).getByRole('checkbox', { name: 'LAL @ UTAH' })).toBeChecked()
    expect(within(games).getByRole('button', { name: 'LAL @ UTAH, 2 players' })).toBeVisible()
    expect(within(games).queryByRole('checkbox', { name: 'Austin Reaves' })).not.toBeInTheDocument()
    await user.click(within(games).getByRole('button', { name: 'LAL @ UTAH, 2 players' }))
    expect(within(games).getByRole('checkbox', { name: 'Austin Reaves' })).toBeChecked()
    expect(within(games).getByRole('checkbox', { name: 'Bench Guy' })).toBeChecked()
    await user.click(within(games).getByRole('checkbox', { name: 'Austin Reaves' }))
    expect(playText().some(text => text.includes('Austin Reaves makes layup'))).toBe(false)
    expect(playText().some(text => text.includes('Bench Guy makes dunk'))).toBe(true)
    expect(within(feed).getByRole('button', { name: 'Game: Bench Guy' })).toBeInTheDocument()
    await user.click(header)
    expect(header).toHaveAttribute('aria-expanded', 'false')
    expect(within(mine).queryByRole('region', { name: 'Live plays' })).not.toBeInTheDocument()
    expect(within(mine).getByRole('button', { name: 'Live plays' })).toBeInTheDocument()
    await user.click(header)
    expect(within(mine).getByRole('heading', { name: 'Playing' })).toBeInTheDocument()
    expect(within(mine).getByRole('region', { name: 'Live plays' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'No spoilers' }))
    expect(screen.queryByRole('button', { name: 'Live plays' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Live plays' })).not.toBeInTheDocument()
  })

  it('keeps the my-players play feed on a finished past day', async () => {
    localStorage.setItem('fw:myTeam.id', '8')
    const user = userEvent.setup()
    const finishedBox = {
      ...box,
      plays: [
        { id: '1', period: 4, clock: '5:00', text: 'Austin Reaves misses jumper', team_id: '13', scoring: false, points: 0, away_score: 120, home_score: 110, kind: 'play', athlete_ids: ['1'] },
        { id: '2', period: 4, clock: '4:12', text: 'Austin Reaves makes layup', team_id: '13', scoring: true, points: 2, away_score: 122, home_score: 110, kind: 'score', athlete_ids: ['1'] },
        { id: '3', period: 4, clock: '4:00', text: 'Austin Reaves enters the game for Bench Guy', team_id: '13', scoring: false, points: 0, away_score: 122, home_score: 110, kind: 'sub', athlete_ids: ['1', '2'] },
      ],
    }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      const rosterDay = rosterDayResponse(url, finishedLalRosterDay)
      if (rosterDay) return rosterDay
      if (url.includes('/teams')) return json([{ team_id: 8, team_name: "Dor's Injured Team", abbrev: 'DOR' }])
      if (url.includes('/players/')) return json(seasonList)
      if (url.includes('/nba/scoreboard/values')) return json({ ...values, date })
      if (url.includes('/nba/scoreboard') && !url.includes('/values')) return json({ ...board, date })
      if (url.includes('/boxscore')) return json(finishedBox)
      return json({}, 404)
    }))
    renderWithProviders(<MyTeamProvider><BoxScores /></MyTeamProvider>, { route: '/box-scores?date=2026-10-25' })
    const mine = await screen.findByRole('region', { name: 'My players' })
    expect(within(mine).getByRole('button', { name: /My players/ })).toHaveAttribute('aria-expanded', 'false')
    expect(within(mine).queryByRole('button', { name: 'Live plays' })).not.toBeInTheDocument()
    const plays = await within(mine).findByRole('button', { name: 'Plays' })
    await user.click(plays)
    expect(within(mine).getByRole('button', { name: /My players/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('dialog', { name: 'Plays' })).not.toBeInTheDocument()
    const feed = await within(mine).findByRole('region', { name: 'Plays' })
    await within(feed).findByText('makes layup')
    const playText = () => within(feed).getAllByRole('listitem').map(item => item.textContent ?? '')
    expect(playText().some(text => text.includes('makes layup'))).toBe(true)
    expect(playText().some(text => text.includes('misses jumper'))).toBe(true)
    expect(playText().some(text => text.includes('enters the game for Bench Guy'))).toBe(true)
    expect(playText()[0]).toContain('enters the game for Bench Guy')
    expect(playText()[2]).toContain('misses jumper')
    const matchup = within(feed).getAllByRole('button', { name: 'LAL @ UTAH' })[0]
    expect(matchup.querySelectorAll('img')).toHaveLength(2)
    await user.click(within(mine).getByRole('button', { name: /My players/ }))
    expect(within(mine).queryByRole('region', { name: 'Plays' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'No spoilers' }))
    expect(screen.queryByRole('button', { name: 'Plays' })).not.toBeInTheDocument()
  })

  it('moves to the next date', async () => {
    const user = userEvent.setup()
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    await screen.findByRole('button', { name: /Final/ })
    await user.click(screen.getByRole('button', { name: 'Next day' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Choose a date' })).toHaveTextContent('Oct 26')
    })
  })

  it('opens a calendar limited to the regular season', async () => {
    const user = userEvent.setup()
    renderWithProviders(<BoxScores />, { route: '/box-scores?date=2026-10-25' })
    await screen.findByRole('button', { name: /Final/ })
    await user.click(screen.getByRole('button', { name: 'Choose a date' }))
    const calendar = await screen.findByRole('dialog', { name: 'Choose a date' })
    await waitFor(() => {
      expect(within(calendar).getByRole('button', { name: 'October 19, 2026' })).toBeDisabled()
    })
    expect(within(calendar).getByRole('button', { name: 'Previous month' })).toBeDisabled()
    expect(within(calendar).getByRole('button', { name: 'October 20, 2026' })).toBeEnabled()
    await user.click(within(calendar).getByRole('button', { name: 'October 28, 2026' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Choose a date' })).toHaveTextContent('Oct 28')
    })
    expect(screen.queryByRole('dialog', { name: 'Choose a date' })).not.toBeInTheDocument()
  })
})
