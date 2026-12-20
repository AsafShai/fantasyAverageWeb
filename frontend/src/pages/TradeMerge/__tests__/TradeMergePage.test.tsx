import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes } from 'react-router'
import { renderWithProviders } from '../../../test/helpers'
import { MyTeamProvider } from '../../../context/MyTeamContext'
import TradeMergePage from '../TradeMergePage'

const CATS = ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS']
const TEAMS = [
  { team_id: 1, team_name: 'Trust the process' },
  { team_id: 2, team_name: 'DORELIT' },
  { team_id: 3, team_name: "Khachapuri's" },
]

let nextId = 100
function player(name: string, teamId: number, pts: number, reb: number, ast: number, status: 'ONTEAM' | 'FREEAGENT' = 'ONTEAM') {
  const gp = 10
  return {
    player_id: ++nextId, player_name: name, pro_team: 'BOS', positions: ['SF'], team_id: status === 'ONTEAM' ? teamId : 0, status, has_data: true,
    stats: { pts: pts * gp, reb: reb * gp, ast: ast * gp, stl: 10, blk: 5, three_pm: 15, fgm: 70, fga: 150, ftm: 30, fta: 40, fg_percentage: 70 / 150, ft_percentage: 0.75, minutes: 300, gp },
  }
}

const PLAYERS = [
  player('Jayson Tatum', 1, 26, 8, 5),
  player('Domantas Sabonis', 1, 19, 13, 6),
  player('Josh Giddey', 1, 9, 4, 7),
  player('Anthony Edwards', 2, 27, 5, 4),
  player('Jrue Holiday', 2, 13, 4, 6),
  player('Tyrese Maxey', 3, 26, 3, 6),
  player('Bam Adebayo', 3, 18, 10, 4),
  player('Ziaire Williams', 0, 10, 3, 2, 'FREEAGENT'),
]

const RANKINGS = {
  averages_rankings: TEAMS.map((team, i) => ({ team, category_ranks: Object.fromEntries(CATS.map((c, j) => [c, ((i + j) % 3) + 1])) })),
  totals_rankings: [],
  categories: CATS,
}

function stubApi() {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.includes('/players')) return Response.json({ players: PLAYERS, total_count: PLAYERS.length, page: 1, limit: 1200, has_more: false, categories: CATS })
    if (url.includes('/teams')) return Response.json(TEAMS)
    if (url.includes('/rankings')) return Response.json(RANKINGS)
    if (url.includes('/league/summary')) return Response.json({ season_start: '2026-10-21', data_date: '2026-12-18' })
    if (url.includes('/league/activity')) return Response.json({ teams: [], moves: [], pending_trades: [] })
    return new Response('not found', { status: 404 })
  }))
}

function renderPage(state?: unknown) {
  return renderWithProviders(
    <MyTeamProvider>
      <Routes>
        <Route path="/trade" element={<TradeMergePage />} />
      </Routes>
    </MyTeamProvider>,
    { route: state ? { pathname: '/trade', state } as unknown as string : '/trade' },
  )
}

const deal = () => screen.getByRole('region', { name: 'The deal' })
const lane = (name: string) => within(deal()).getByRole('region', { name })

describe('Trade Analyzer (merged)', () => {
  beforeEach(() => { localStorage.clear(); stubApi() })
  afterEach(() => vi.unstubAllGlobals())

  it('starts empty, with no team picked', async () => {
    renderPage()
    expect(await screen.findByText('Choose a team to see its players.')).toBeInTheDocument()
    expect(screen.getByText('Choose another team, or free agents.')).toBeInTheDocument()
    expect(within(deal()).getByText('Nothing picked yet')).toBeInTheDocument()
    expect(screen.getByText('Add players to the deal')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Category weights: even/ })).toHaveTextContent('Even')
  })

  it('builds a two-team deal from the side lists: a ticked player goes to the team on the other side', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Team on the left'), '1')
    await user.selectOptions(screen.getByLabelText('Team on the right'), '2')
    await user.click(screen.getByRole('checkbox', { name: 'Send Domantas Sabonis' }))
    await user.click(screen.getByRole('checkbox', { name: 'Send Anthony Edwards' }))

    expect(within(deal()).getByText('2 teams · 2 players traded')).toBeInTheDocument()
    expect(within(lane('Trust the process')).getByLabelText('Where Domantas Sabonis goes')).toHaveValue('2')
    const sourcePill = within(lane('DORELIT')).getByText('← Trust the process')
    expect(sourcePill).toHaveClass('tm-ftag')
    expect(sourcePill).toHaveAttribute('title', 'From Trust the process')
    // Players is the default tab: today's Selected players table.
    expect(screen.getByRole('tab', { name: 'Players' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'By sender' })).toBeInTheDocument()

    // Unticking takes him out again.
    await user.click(screen.getByRole('checkbox', { name: 'Take Domantas Sabonis out of the deal' }))
    expect(within(deal()).getByText('2 teams · 1 player traded')).toBeInTheDocument()
  })

  it('adds a third team from the league search, and free agents as a lane', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Team on the left'), '1')
    await user.selectOptions(screen.getByLabelText('Team on the right'), '2')
    await user.click(screen.getByRole('checkbox', { name: 'Send Domantas Sabonis' }))
    await user.type(screen.getByLabelText('Search any player in the league to add'), 'maxey')
    await user.click(screen.getByRole('checkbox', { name: "Add Tyrese Maxey to the deal, from Khachapuri's" }))
    // A pick closes the list and clears the search, so the deal is in view again.
    expect(screen.queryByRole('checkbox', { name: /Tyrese Maxey/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Search any player in the league to add')).toHaveValue('')
    expect(within(lane("Khachapuri's")).getByLabelText('Where Tyrese Maxey goes')).toHaveValue('1')

    await user.selectOptions(screen.getByLabelText('Team on the right'), String(-1))
    await user.click(screen.getByRole('checkbox', { name: 'Pick up Ziaire Williams' }))
    expect(within(deal()).getByText('3 teams · 2 players traded · 1 pick-up')).toBeInTheDocument()
    expect(within(lane('Free agents')).getByLabelText('Who picks up Ziaire Williams')).toHaveValue('1')
    // A team player ticked with Free agents on the other side is dropped to waivers.
    await user.click(screen.getByRole('checkbox', { name: 'Send Josh Giddey' }))
    expect(within(lane('Trust the process')).getByLabelText('Where Josh Giddey goes')).toHaveValue('-1')
  })

  it('shows each roster before and after, and who counts, under Roster impact', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Team on the left'), '1')
    await user.selectOptions(screen.getByLabelText('Team on the right'), '2')
    await user.click(screen.getByRole('checkbox', { name: 'Send Domantas Sabonis' }))
    await user.click(screen.getByRole('tab', { name: 'Roster impact' }))
    expect(screen.getByText('3 of 3 count')).toBeInTheDocument()
    expect(screen.getByText('2 of 2 count')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Who counts on Trust the process/ }))
    const roster = screen.getByRole('region', { name: 'Trade analysis' })
    const grid = roster.querySelector('.tm-rgrid')
    expect(grid).toBeTruthy()
    expect(grid!.querySelector('.tm-tbl')).toBeTruthy()
    expect(grid!.querySelector('.tm-cwp')).toBeTruthy()
    expect([...grid!.children].map(el => el.className)).toEqual(['tm-rtable', 'tm-cwp'])
    expect(screen.getByRole('columnheader', { name: 'After' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Change' })).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Josh Giddey counts before the deal' }))
    expect(screen.getByText('2 of 3 count')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Reset' })).toHaveLength(1)
    expect(screen.getAllByText(/custom unticks/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/custom unticks · Reset/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByText('3 of 3 count')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Side by side' }))
    expect(screen.getByRole('table', { name: 'Category comparison' })).toBeInTheDocument()
  })

  it('desktop drag and drop: a player dropped on a team card goes there', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Team on the left'), '1')
    await user.selectOptions(screen.getByLabelText('Team on the right'), '2')
    await user.click(screen.getByRole('checkbox', { name: 'Send Domantas Sabonis' }))
    const row = screen.getByRole('checkbox', { name: 'Send Josh Giddey' }).closest('li')!
    const target = lane('DORELIT')
    fireEvent.dragStart(row, { dataTransfer: { setData: () => {}, effectAllowed: '' } })
    fireEvent.dragOver(target, { dataTransfer: { dropEffect: '' } })
    fireEvent.drop(target, { dataTransfer: {} })
    await waitFor(() => expect(within(lane('Trust the process')).getByLabelText('Where Josh Giddey goes')).toHaveValue('2'))
  })

  it('opens on a deal handed over by another page', async () => {
    renderPage({
      tradePreset: {
        teamA: TEAMS[0], teamB: TEAMS[1],
        playersA: [{ player_name: 'Jayson Tatum', player_id: PLAYERS[0].player_id }],
        playersB: [{ player_name: 'Anthony Edwards', player_id: PLAYERS[3].player_id }],
      },
    })
    expect(await within(await screen.findByRole('region', { name: 'The deal' })).findByText('2 teams · 2 players traded')).toBeInTheDocument()
    expect(screen.getByLabelText('Team on the left')).toHaveValue('1')
  })

  it('keeps a 0-GP rostered player on the list after a period switch', async () => {
    const idle = {
      ...player('Idle Guard', 1, 0, 0, 0),
      has_data: false,
      stats: { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, three_pm: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, fg_percentage: 0, ft_percentage: 0, minutes: 0, gp: 0 },
    }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.includes('/players')) return Response.json({ players: [...PLAYERS, idle], total_count: PLAYERS.length + 1, page: 1, limit: 1200, has_more: false, categories: CATS })
      if (url.includes('/teams')) return Response.json(TEAMS)
      if (url.includes('/rankings')) return Response.json(RANKINGS)
      if (url.includes('/league/summary')) return Response.json({ season_start: '2026-10-21', data_date: '2026-12-18' })
      if (url.includes('/league/activity')) return Response.json({ teams: [], moves: [], pending_trades: [] })
      return new Response('not found', { status: 404 })
    }))
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Team on the left'), '1')
    expect(await screen.findByText('Idle Guard')).toBeInTheDocument()
    expect(screen.getAllByText('0 GP').length).toBeGreaterThan(0)
    expect(within(screen.getByRole('complementary', { name: 'Left list' })).getByText('BOS · SF · 0.0 MIN · 0 GP')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Last 7' }))
    expect(await screen.findByText('Idle Guard')).toBeInTheDocument()
    expect(within(screen.getByRole('complementary', { name: 'Left list' })).getByText('4 players')).toBeInTheDocument()
  })

  it('does not write Trade Analyzer weights into Player Rankings', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('button', { name: /Category weights: even/ })
    await user.click(screen.getByRole('button', { name: /Category weights: even/ }))
    await user.click(screen.getAllByRole('button', { name: 'punt' })[0])
    await waitFor(() => expect(localStorage.getItem('fw:tradeMerge.weights')).toBeTruthy())
    expect(localStorage.getItem('fw:playerRankings.weights')).toBeNull()
  })

  it('shows position, rank and GP in the team picker and free-agent search', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Team on the left'), '1')
    const left = screen.getByRole('complementary', { name: 'Left list' })
    expect(within(left).getAllByText(/^BOS · SF · #\d+ · 30\.0 MIN · 10 GP$/).length).toBeGreaterThan(0)
    expect(within(left).queryByText(/PTS, /)).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Team on the right'), String(-1))
    await user.type(screen.getByLabelText('Find a free agent'), 'ziaire')
    const fa = screen.getByRole('complementary', { name: 'Right list' })
    expect(within(fa).getByText(/^BOS · SF · #\d+ · 30\.0 MIN · 10 GP$/)).toBeInTheDocument()
    expect(within(fa).queryByText(/PTS, /)).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Search any player in the league to add'), 'tatum')
    const searchRow = screen.getByRole('checkbox', { name: 'Add Jayson Tatum to the deal, from Trust the process' }).closest('li')
    expect(searchRow).toHaveTextContent(/SF · #\d+ · 10 GP/)
    expect(searchRow).not.toHaveTextContent(/PTS/)
  })

  it('shows each player\'s categories as tiles coloured by Z, a punted one grey and struck through', async () => {
    localStorage.setItem('fw:tradeMerge.weights', JSON.stringify({ 'FG%': 1, 'FT%': 1, '3PM': 1, REB: 1, AST: 1, STL: 1, BLK: 0, PTS: 1 }))
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Team on the left'), '1')
    const tiles = within(screen.getByRole('complementary', { name: 'Left list' })).getByLabelText('Jayson Tatum, per game')
    const cells = tiles.querySelectorAll('.tm-tile')
    expect(cells).toHaveLength(9)
    expect([...cells].map(c => c.querySelector('i')?.textContent)).toEqual([...CATS, 'Z'])
    // Every scored tile carries a heat colour; MIN and GP stay plain text on the line above.
    expect((cells[0] as HTMLElement).style.background).not.toBe('')
    expect(tiles.textContent).not.toMatch(/MIN|GP/)
    // BLK is punted: no heat colour, value struck through.
    expect(cells[6]).toHaveClass('off')
    expect((cells[6] as HTMLElement).style.background).toBe('')
    await user.click(screen.getByRole('checkbox', { name: 'Send Jayson Tatum' }))
    // The same strip sits under the player in the deal.
    expect(within(screen.getByRole('region', { name: 'The deal' })).getByLabelText('Jayson Tatum, per game')).toBeInTheDocument()
  })

  it('keeps the injury tag on picker and search rows', async () => {
    const hurt = { ...PLAYERS[0], injured: true }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.includes('/players')) return Response.json({ players: [hurt, ...PLAYERS.slice(1)], total_count: PLAYERS.length, page: 1, limit: 1200, has_more: false, categories: CATS })
      if (url.includes('/teams')) return Response.json(TEAMS)
      if (url.includes('/rankings')) return Response.json(RANKINGS)
      if (url.includes('/league/summary')) return Response.json({ season_start: '2026-10-21', data_date: '2026-12-18' })
      if (url.includes('/league/activity')) return Response.json({ teams: [], moves: [], pending_trades: [] })
      return new Response('not found', { status: 404 })
    }))
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Team on the left'), '1')
    const left = screen.getByRole('complementary', { name: 'Left list' })
    expect(within(left).getByText('Injured')).toBeInTheDocument()
    expect(within(left).getAllByText(/BOS · SF · #\d+ · 30\.0 MIN · 10 GP/).length).toBeGreaterThan(0)

    await user.type(screen.getByLabelText('Search any player in the league to add'), 'tatum')
    const searchRow = screen.getByRole('checkbox', { name: 'Add Jayson Tatum to the deal, from Trust the process' }).closest('li')
    expect(searchRow).toHaveTextContent(/SF · #\d+ · 10 GP/)
    expect(searchRow).toHaveTextContent('Injured')
  })

  it('keeps league team order and shows no My Team badge when none is chosen', async () => {
    renderPage()
    const left = await screen.findByLabelText('Team on the left')
    expect([...left.querySelectorAll('option')].map(o => o.textContent)).toEqual([
      'Choose a team...', 'Trust the process', 'DORELIT', "Khachapuri's", 'Free agents',
    ])
    expect(screen.queryByText('My Team')).not.toBeInTheDocument()
  })

  it('puts My team first in the pickers, deal lanes, and destinations, with a My Team badge', async () => {
    localStorage.setItem('fw:myTeam.id', '2')
    const user = userEvent.setup()
    renderPage()
    const left = await screen.findByLabelText('Team on the left')
    expect([...left.querySelectorAll('option')].map(o => o.textContent)).toEqual([
      'Choose a team...', 'DORELIT (My Team)', 'Trust the process', "Khachapuri's", 'Free agents',
    ])

    await user.selectOptions(left, '1')
    await user.selectOptions(screen.getByLabelText('Team on the right'), '2')
    await user.click(screen.getByRole('checkbox', { name: 'Send Domantas Sabonis' }))
    await user.type(screen.getByLabelText('Search any player in the league to add'), 'maxey')
    await user.click(screen.getByRole('checkbox', { name: "Add Tyrese Maxey to the deal, from Khachapuri's" }))

    const lanes = within(deal()).getAllByRole('region')
    expect(lanes.map(el => el.getAttribute('aria-label'))).toEqual(['DORELIT', 'Trust the process', "Khachapuri's"])
    expect(within(lane('DORELIT')).getByText('My Team')).toBeInTheDocument()
    expect(within(lane('Trust the process')).queryByText('My Team')).not.toBeInTheDocument()

    const dest = within(lane('Trust the process')).getByLabelText('Where Domantas Sabonis goes')
    expect([...dest.querySelectorAll('option')].map(o => o.textContent)).toEqual([
      '→ DORELIT (My Team)', "→ Khachapuri's", '→ Waivers',
    ])

    await user.click(screen.getByRole('tab', { name: 'Roster impact' }))
    const teamTabs = screen.getByRole('radiogroup', { name: 'Team' })
    expect(within(teamTabs).getAllByRole('radio').map(el => el.textContent)).toEqual([
      'DORELITMy Team', 'Trust the process', "Khachapuri's",
    ])
    expect(within(teamTabs).getByRole('radio', { name: /DORELIT/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('Clear starts over', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Team on the left'), '1')
    await user.click(screen.getByRole('checkbox', { name: 'Send Domantas Sabonis' }))
    await user.click(screen.getByRole('button', { name: 'Clear the deal' }))
    expect(within(deal()).getByText('Nothing picked yet')).toBeInTheDocument()
  })
})
