import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes, useLocation } from 'react-router'
import { renderWithProviders } from '../../test/helpers'
import { MyTeamProvider } from '../../context/MyTeamContext'
import { gameZ } from '../../components/boxScores/slateValues'
import { signedZ } from '../../components/boxScores/linesOfTheNightFormat'
import type { Player } from '../../types/api'
import type { InjuryBadgeInfo } from '../../types/injury'
import type { WithWithoutTeamSeason } from '../../types/withWithout'
import WithWithout from '../WithWithout'

const FIELDS = ['MIN', 'PTS', 'REB', 'AST', 'STL', 'BLK', '3PM', 'FGM', 'FGA', 'FTM', 'FTA', 'TO', '3PA', 'OREB', 'DREB', 'PF']
const g = (min: number, pts: number) => [min, pts, 5, 3, 1, 1, 2, 5, 10, 2, 2, 1, 5, 1, 4, 2]

const season: WithWithoutTeamSeason = {
  team_id: 11, abbr: 'IND', name: 'Indiana Pacers', season: '2026-27',
  categories: ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'], reverse_categories: [], line_fields: FIELDS,
  games: ['10-22', '10-24', '10-26', '10-28'].map((d, i) => ({ game_id: `g${i}`, date: `2026-${d}`, opp: 'BOS', home: i % 2 === 0, result: 'W 110-100' })),
  players: [
    { player_id: 1, name: 'Tyrese Haliburton', pos: 'PG', two_way: false, approx: false, out_today: { status: 'Out', note: 'Left Hamstring Strain' }, owner: { team_id: 9, abbrev: 'KHA', name: 'Khachapuri' }, lines: [g(34, 20), 0, g(33, 18), 0] },
    { player_id: 2, name: 'Andrew Nembhard', pos: 'PG', two_way: false, approx: false, out_today: null, owner: null, lines: [g(28, 10), g(36, 22), g(27, 12), g(35, 20)] },
    { player_id: 3, name: 'Braden Smith', pos: 'G', two_way: true, approx: false, out_today: null, owner: null, lines: [0, g(12, 4), 0, 0] },
  ],
}

function stubApi(myPlayers: unknown[] = [], badges?: InjuryBadgeInfo[], teamSeason = season) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.includes('/injuries/badges?include_available=true') && badges) return Response.json({ date: '2026-10-28', badges })
    if (url.includes('/nba/with-without/teams')) return Response.json({ teams: [{ team_id: 11, abbr: 'IND', name: 'Indiana Pacers', has_out_today: true }] })
    if (url.includes('/nba/with-without/11')) return Response.json(teamSeason)
    if (url.includes('/teams/')) return Response.json([{ team_id: 9, team_name: 'Khachapuri' }])
    if (url.includes('/players')) return Response.json({ players: myPlayers, total_count: myPlayers.length, page: 1, limit: 1200, has_more: false })
    return new Response('not found', { status: 404 })
  }))
}

function TradeStateProbe() {
  const loc = useLocation()
  return <pre data-testid="trade-state">{loc.pathname + loc.search} {JSON.stringify(loc.state)}</pre>
}

function renderPage() {
  return renderWithProviders(
    <MyTeamProvider>
      <Routes>
        <Route path="/with-without" element={<WithWithout />} />
        <Route path="/trade" element={<TradeStateProbe />} />
      </Routes>
    </MyTeamProvider>,
    { route: '/with-without' },
  )
}

describe('With / Without page', () => {
  beforeEach(() => { localStorage.clear(); stubApi() })
  afterEach(() => vi.unstubAllGlobals())

  it('starts with no team, then compares teammates with and without the picked player', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText('Pick an NBA team to start')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Pick an NBA team/ }))
    await user.click(screen.getByRole('option', { name: /Indiana Pacers/ }))

    // Only players who missed games can be picked; out today first, earlier absences still listed.
    expect(await screen.findByText('Players to compare')).toBeInTheDocument()
    const options = screen.getAllByRole('button', { name: /missed/i })
    expect(options.map(b => b.textContent)).toEqual([
      expect.stringContaining('Tyrese Haliburton'),
      expect.stringContaining('Braden Smith'),
    ])
    expect(options[0]).toHaveTextContent('Missed 2')
    expect(options[0]).toHaveTextContent('Out')
    expect(options[0]).not.toHaveTextContent('Left Hamstring Strain')
    expect(options[1]).toHaveTextContent('Missed 3')
    expect(options[1]).not.toHaveTextContent('Two-way')
    expect(screen.queryByRole('button', { name: /Andrew Nembhard/ })).not.toBeInTheDocument() // never missed

    await user.click(options[0])
    expect(screen.getByRole('button', { name: 'Remove Tyrese Haliburton' })).toBeInTheDocument()
    const summary = screen.getByRole('region', { name: 'Game split' })
    expect(within(summary).getByText('Without').parentElement).toHaveTextContent('2 games')

    // Nembhard has only 2 games without, so he is hidden until asked for.
    expect(screen.getByText(/1 player hidden: fewer than 3 games without/)).toBeInTheDocument()
    expect(screen.queryByText('Andrew Nembhard')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show them' }))

    // with = games 1 & 3 (10, 12 pts), without = 2 & 4 (22, 20 pts).
    expect(screen.getByText('Andrew Nembhard')).toBeInTheDocument()
    expect(screen.getByText('Small sample')).toBeInTheDocument()
    const teammate = within(screen.getByRole('article', { name: 'Andrew Nembhard' }))
    expect(teammate.getByText('With', { exact: true }).closest('div')).toHaveTextContent('2 games')
    expect(teammate.getByText('Without', { exact: true }).closest('div')).toHaveTextContent('2 games')
    expect(screen.getByText('+10.0')).toBeInTheDocument()
    // Smith only played a "without" game, so he has no row.
    expect(screen.queryByText('Braden Smith')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show details for Andrew Nembhard' }))
    expect(screen.getByRole('button', { name: 'Hide details for Andrew Nembhard' })).toHaveAttribute('aria-expanded', 'true')
    await user.click(screen.getByRole('button', { name: 'Game-by-game log' }))
    const tabs = within(screen.getByRole('group', { name: 'Which games' }))
    expect(tabs.getByRole('button', { name: 'All games · 4' })).toBeInTheDocument()
    await user.click(tabs.getByRole('button', { name: 'Without · 2' }))
    expect(screen.getAllByText('Without', { selector: 'span' }).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Box score for Oct 24 @ BOS' })).toHaveAttribute('href', '/box-scores?date=2026-10-24&game=g1')
    expect(screen.queryByRole('link', { name: 'Box score for Oct 22 vs BOS' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'View games' }))
    expect(screen.getByRole('link', { name: 'Box score for Oct 22 vs BOS' })).toHaveAttribute('href', '/box-scores?date=2026-10-22&game=g0')

    await user.click(screen.getByRole('button', { name: 'Open in Trade Analyzer' }))
    await waitFor(() => expect(screen.getByTestId('trade-state')).toHaveTextContent('/trade?side=B'))
    expect(screen.getByTestId('trade-state')).toHaveTextContent('"mode":"freeAgent"')
    expect(screen.getByTestId('trade-state')).toHaveTextContent('Andrew Nembhard')
  })

  it('opens on a team with your player and someone out today, without picking anyone', async () => {
    localStorage.setItem('fw:myTeam.id', '9')
    stubApi([{
      player_id: 50, player_name: 'Pascal Siakam', pro_team: 'IND', positions: ['PF'], team_id: 9, status: 'ONTEAM',
      stats: { pts: 200, reb: 70, ast: 35, stl: 9, blk: 5, three_pm: 12, fgm: 80, fga: 160, ftm: 30, fta: 40, fg_percentage: 0.5, ft_percentage: 0.75, minutes: 330, gp: 10 },
    }])
    renderPage()
    expect(await screen.findByText('Players to compare')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Indiana Pacers/ })).toBeInTheDocument()
    expect(screen.getByText('Opened on Indiana Pacers: you have players here and someone is out today.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument()
  })

  it('groups by injury status and puts players with more missed games first within a status', async () => {
    const user = userEvent.setup()
    const report = (player: string, status: string, team = 'Indiana Pacers'): InjuryBadgeInfo => ({
      player, status, team, source: 'report', injury: 'Left ankle soreness',
    })
    const additionalPlayer = (id: number, name: string, lines: WithWithoutTeamSeason['players'][number]['lines']) =>
      ({ ...season.players[1], player_id: id, name, lines })
    stubApi([], [
      report('Tyrese Haliburton', 'Questionable'), // replaces the legacy Out
      report('Andrew Nembhard', 'Out'), // no missed games
      report('Avery Pacer', 'Out'),
      report('Zeke Pacer', 'Out'),
      report('Doubtful Pacer', 'Doubtful'),
      report('Zach Pacer', 'Questionable'),
      report('Probable Pacer', 'Probable'),
      report('Available Pacer', 'Available'),
      report('Another Pacer', 'Questionable'), // no season data: not a comparison candidate
      report('Braden Smith', 'Out', 'Boston Celtics'), // former team must not inherit this status
    ], { ...season, players: [
      ...season.players,
      additionalPlayer(4, 'Doubtful Pacer', [g(30, 12), g(30, 12), g(30, 12), 0]),
      additionalPlayer(5, 'Probable Pacer', [g(30, 12), 0, 0, 0]),
      additionalPlayer(6, 'Available Pacer', [g(30, 12), g(30, 12), g(30, 12), 0]),
      additionalPlayer(7, 'Avery Pacer', [g(30, 12), g(30, 12), g(30, 12), 0]),
      additionalPlayer(8, 'Zeke Pacer', [g(30, 12), 0, 0, 0]),
      additionalPlayer(9, 'Zach Pacer', [g(30, 12), 0, 0, 0]),
    ] })
    localStorage.setItem('fw:withWithout.team', '11')
    renderPage()

    const pick = await screen.findByRole('button', { name: /Tyrese Haliburton.*Questionable.*Missed 2/ })
    const headings = within(screen.getByRole('region', { name: 'Set up comparison' })).getAllByRole('heading', { level: 3 })
    expect(headings.map(heading => heading.textContent)).toEqual(['Players to compare', 'Out 3', 'Previous absences 6'])
    expect(screen.getAllByRole('button', { name: /Missed \d/ })).toEqual([
      screen.getByRole('button', { name: /Zeke Pacer.*Out.*Missed 3/ }),
      screen.getByRole('button', { name: /Avery Pacer.*Out.*Missed 1/ }),
      screen.getByRole('button', { name: /Doubtful Pacer.*Doubtful.*Missed 1/ }),
      screen.getByRole('button', { name: /Zach Pacer.*Questionable.*Missed 3/ }),
      pick,
      screen.getByRole('button', { name: /Probable Pacer.*Probable.*Missed 3/ }),
      screen.getByRole('button', { name: /Braden Smith.*Missed 3/ }),
      screen.getByRole('button', { name: /Available Pacer.*Available.*Missed 1/ }),
    ])
    expect(screen.queryByText('Left ankle soreness')).not.toBeInTheDocument()
    expect(within(pick).getByText('Questionable')).toHaveAttribute('title', 'Questionable\nNBA report')
    expect(screen.getByText('No missed games')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Andrew Nembhard/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Another Pacer')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Braden Smith.*Missed 3/ })).not.toHaveTextContent('Out')

    await user.click(pick)
    expect(screen.getByText('Questionable')).toBeVisible()
    const split = screen.getByRole('region', { name: 'Game split' })
    expect(within(split).getByText('Without').parentElement).toHaveTextContent('2 games')
  })

  const leaguePlayer = (id: number, pts: number) => ({
    player_id: id, player_name: `League Player ${id}`, pro_team: 'BOS', positions: ['PG'], team_id: 0, status: 'FREEAGENT',
    stats: { pts, reb: pts / 4, ast: pts / 5, stl: 9, blk: 5, three_pm: 12, fgm: pts / 2.5, fga: 160, ftm: 30, fta: 40, fg_percentage: pts / 400, ft_percentage: 0.75, minutes: 330, gp: 10 },
  })

  it('compares only the games of the chosen period', async () => {
    const user = userEvent.setup()
    localStorage.setItem('fw:withWithout.team', '11')
    renderPage()
    expect(await screen.findByRole('button', { name: /Braden Smith.*Missed 3/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Custom/ }))
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-10-23' } })
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-10-26' } })
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(screen.getByText('Oct 23 – Oct 26 · 2 team games')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Braden Smith.*Missed 1/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Tyrese Haliburton.*Missed 1/ }))
    const split = within(screen.getByRole('region', { name: 'Game split' }))
    expect(split.getByText('With').parentElement).toHaveTextContent('1 game')
    expect(split.getByText('Without').parentElement).toHaveTextContent('1 game')
    // One game without is all the period has, so small samples show from the start.
    const teammate = within(screen.getByRole('article', { name: 'Andrew Nembhard' }))
    expect(teammate.getByText('Small sample')).toBeInTheDocument()
    expect(teammate.getByText('+10.0')).toBeInTheDocument() // 22 without, 12 with

    // Back to the season: the pick stays, and the small-sample filter is on again.
    await user.click(screen.getByRole('button', { name: /Full Season/ }))
    expect(split.getByText('Without').parentElement).toHaveTextContent('2 games')
    expect(screen.queryByRole('article', { name: 'Andrew Nembhard' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Tyrese Haliburton' })).toBeInTheDocument()
  })

  it('says so when the period has no games to compare with', async () => {
    const user = userEvent.setup()
    localStorage.setItem('fw:withWithout.team', '11')
    renderPage()
    await user.click(await screen.findByRole('button', { name: /Tyrese Haliburton.*Missed 2/ }))
    await user.click(screen.getByRole('button', { name: /Custom/ }))
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-10-27' } })
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-10-28' } })
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(screen.getByText('No “with” games in this split')).toBeInTheDocument()
    expect(screen.getByText('A longer period may have some.')).toBeInTheDocument()
  })

  it('gives every game in the log the Z the box score gives it, and its breakdown', async () => {
    const user = userEvent.setup()
    localStorage.setItem('fw:withWithout.team', '11')
    const pool = [leaguePlayer(71, 250), leaguePlayer(72, 150), leaguePlayer(73, 100)]
    stubApi(pool)
    renderPage()
    await user.click(await screen.findByRole('button', { name: /Tyrese Haliburton.*Missed 2/ }))
    await user.click(screen.getByRole('button', { name: 'Show them' }))
    await user.click(screen.getByRole('button', { name: 'Show details for Andrew Nembhard' }))
    await user.click(screen.getByRole('button', { name: 'Game-by-game log' }))
    const log = within(screen.getByRole('region', { name: 'Andrew Nembhard game log' }))
    expect(log.getAllByRole('columnheader').slice(0, 3).map(head => head.textContent)).toEqual(['Game', 'Z', 'MIN'])

    const best = season.players[1].lines[1] as number[]
    const z = gameZ({ ...Object.fromEntries(FIELDS.map((f, i) => [f, best[i]])), 'FG%': 0.5, 'FT%': 1 }, pool as unknown as Player[], season.categories, [])!
    const button = within(log.getByRole('row', { name: /Oct 24 @ BOS/ })).getByRole('button', { name: /z-score/ })
    expect(button).toHaveTextContent(signedZ(z))
    await user.click(button)
    expect(screen.getByRole('dialog', { name: 'Andrew Nembhard' })).toHaveTextContent('50.0% · 5-10')
    // The average rows carry the split's Z, as on the card.
    expect(log.getByRole('row', { name: /Avg without/ })).toHaveTextContent(/Avg without[+-]\d\.\d\d/)
  })

  it('filters teammate impact by position and leaves the absence picker alone', async () => {
    const user = userEvent.setup()
    const stats = { pts: 120, reb: 40, ast: 20, stl: 8, blk: 6, three_pm: 10, fgm: 50, fga: 110, ftm: 20, fta: 24, fg_percentage: 0.45, ft_percentage: 0.83, minutes: 280, gp: 10 }
    const center = {
      player_id: 4, name: 'Myles Turner', pos: 'C', two_way: false, approx: false, out_today: null, owner: null,
      lines: [g(30, 14), g(28, 12), g(31, 16), g(29, 11)],
    }
    stubApi([
      { player_id: 2, player_name: 'Andrew Nembhard', pro_team: 'IND', positions: ['PG'], team_id: 0, status: 'FREEAGENT', stats },
      { player_id: 4, player_name: 'Myles Turner', pro_team: 'IND', positions: ['C'], team_id: 0, status: 'FREEAGENT', stats },
    ], undefined, { ...season, players: [...season.players, center] })
    localStorage.setItem('fw:withWithout.team', '11')
    renderPage()

    await user.click(await screen.findByRole('button', { name: /Tyrese Haliburton.*Missed 2/ }))
    await user.click(screen.getByRole('button', { name: 'Show them' }))
    expect(screen.getByRole('article', { name: 'Andrew Nembhard' })).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Myles Turner' })).toBeInTheDocument()

    const results = screen.getByRole('region', { name: 'Teammate impact' })
    const positions = within(results).getByRole('group', { name: 'Position' })
    await user.click(within(positions).getByRole('button', { name: 'C' }))
    expect(screen.queryByRole('article', { name: 'Andrew Nembhard' })).not.toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Myles Turner' })).toBeInTheDocument()
    expect(within(results).getByRole('status')).toHaveTextContent('1 teammate')

    await user.click(within(positions).getByRole('button', { name: 'PG' }))
    expect(screen.getByRole('article', { name: 'Andrew Nembhard' })).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Myles Turner' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add player' }))
    expect(screen.getByRole('button', { name: /Braden Smith.*Missed 3/ })).toBeInTheDocument()
  })
})
