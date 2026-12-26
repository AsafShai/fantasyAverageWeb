import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes } from 'react-router'
import { renderWithProviders } from '../../../test/helpers'
import { MyTeamProvider } from '../../../context/MyTeamContext'
import TradeMergePage from '../TradeMergePage'

// The phone layout, for the tests that switch it on.
const mobile = vi.hoisted(() => ({ on: false }))
vi.mock('../../../mobile/flag', async importOriginal => ({ ...(await importOriginal<typeof import('../../../mobile/flag')>()), useMobileRedesign: () => mobile.on }))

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

/** Picks players from a team's own list. Each pick closes it, so the next one opens it again. */
async function pickFrom(user: ReturnType<typeof userEvent.setup>, team: string, names: string[]) {
  for (const name of names) {
    if (!within(lane(team)).queryAllByRole('checkbox').length) await user.click(within(lane(team)).getByLabelText('Add players to send...'))
    await user.click(within(lane(team)).getByRole('checkbox', { name: `Add ${name} to the deal, from ${team}` }))
  }
}

/** Desktop: the first team from "Choose a team", picking players in its own list, then "Trade with" a second team. */
async function twoTeams(user: ReturnType<typeof userEvent.setup>, a: string[] = ['Domantas Sabonis'], b: string[] = []) {
  await user.selectOptions(await screen.findByLabelText('Choose a team'), '1')
  await pickFrom(user, 'Trust the process', a)
  await user.selectOptions(screen.getByLabelText('Trade with'), '2')
  await pickFrom(user, 'DORELIT', b)
}

describe('Trade Analyzer (merged)', () => {
  beforeEach(() => { localStorage.clear(); stubApi() })
  afterEach(() => { vi.unstubAllGlobals(); mobile.on = false })

  it('starts empty, in one column like the phone, with no side lists', async () => {
    renderPage()
    expect(await screen.findByLabelText('Choose a team')).toHaveValue('')
    expect(within(deal()).getByText('Nothing picked yet')).toBeInTheDocument()
    expect(screen.getByText('Add players to the deal')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Category weights: even/ })).toHaveTextContent('Even')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(document.querySelector('.tm-one')).toBeTruthy()
  })

  it('builds a two-team deal from each team\'s own list', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Choose a team'), '1')
    // Choosing a team opens its list right away; a pick closes it, and the field opens it again.
    const own = within(lane('Trust the process'))
    expect(own.getByText('They wait until another team joins.')).toBeInTheDocument()
    await user.click(own.getByRole('checkbox', { name: 'Add Domantas Sabonis to the deal, from Trust the process' }))
    expect(own.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(own.getByRole('button', { name: 'Take Domantas Sabonis out of the deal' })).toBeInTheDocument()
    await user.click(own.getByLabelText('Add players to send...'))
    expect(own.getByRole('checkbox', { name: 'Take Domantas Sabonis out of the deal' })).toBeChecked()
    // Done still closes it without a pick.
    await user.click(own.getByRole('button', { name: 'Done' }))
    expect(own.queryByRole('checkbox')).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Trade with'), '2')
    expect(within(lane('DORELIT')).getByText('They go to Trust the process.')).toBeInTheDocument()
    await user.click(within(lane('DORELIT')).getByRole('checkbox', { name: 'Add Anthony Edwards to the deal, from DORELIT' }))

    expect(within(deal()).getByText('2 teams · 2 players traded')).toBeInTheDocument()
    expect(within(lane('Trust the process')).getByLabelText('Where Domantas Sabonis goes')).toHaveValue('2')
    const sourcePill = within(lane('DORELIT')).getByText('← Trust the process')
    expect(sourcePill).toHaveClass('tm-ftag')
    expect(sourcePill).toHaveAttribute('title', 'From Trust the process')
    expect(screen.getByRole('tab', { name: 'Players' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'By sender' })).toBeInTheDocument()

    await user.click(within(lane('Trust the process')).getByRole('button', { name: 'Take Domantas Sabonis out of the deal' }))
    expect(within(deal()).getByText('2 teams · 1 player traded')).toBeInTheDocument()
  })

  it('adds a third team from the league search, and free agents as a lane', async () => {
    const user = userEvent.setup()
    renderPage()
    await twoTeams(user)
    await user.type(screen.getByLabelText('Search any player in the league to add'), 'maxey')
    await user.click(screen.getByRole('checkbox', { name: "Add Tyrese Maxey to the deal, from Khachapuri's" }))
    // A pick from the league search closes it, so the deal is in view again.
    expect(screen.queryByRole('checkbox', { name: /Tyrese Maxey/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Search any player in the league to add')).toHaveValue('')
    expect(within(lane("Khachapuri's")).getByLabelText('Where Tyrese Maxey goes')).toHaveValue('1')

    await user.selectOptions(screen.getByLabelText('Add a team or free agents to the deal'), String(-1))
    await user.click(within(lane('Free agents')).getByRole('checkbox', { name: 'Add Ziaire Williams to the deal, a free agent' }))
    expect(within(lane('Free agents')).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(within(deal()).getByText('3 teams · 2 players traded · 1 pick-up')).toBeInTheDocument()
    expect(within(lane('Free agents')).getByLabelText('Who picks up Ziaire Williams')).toHaveValue('1')
  })

  it('over the roster size: Choose a drop opens the team\'s list for a drop to waivers', async () => {
    const user = userEvent.setup()
    renderPage()
    await twoTeams(user, ['Domantas Sabonis'], ['Anthony Edwards', 'Jrue Holiday'])
    await user.click(within(lane('Trust the process')).getByRole('button', { name: '1 over · Choose a drop' }))
    expect(within(lane('Trust the process')).getByText('Pick who Trust the process drops to waivers.')).toBeInTheDocument()
    await user.click(within(lane('Trust the process')).getByRole('checkbox', { name: 'Add Josh Giddey to the deal, from Trust the process' }))
    expect(within(lane('Trust the process')).getByLabelText('Where Josh Giddey goes')).toHaveValue('-1')
    expect(within(lane('Trust the process')).queryByRole('button', { name: /over · Choose a drop/ })).not.toBeInTheDocument()
  })

  it('an open roster spot: Pick up opens the free agents for that team', async () => {
    const user = userEvent.setup()
    renderPage()
    await twoTeams(user, ['Domantas Sabonis', 'Josh Giddey'], ['Anthony Edwards'])
    await user.click(within(lane('Trust the process')).getByRole('button', { name: '1 open · Pick up for Trust the process' }))
    expect(within(lane('Free agents')).getByText(/Picked up by Trust the process\./)).toBeInTheDocument()
    await user.click(within(lane('Free agents')).getByRole('checkbox', { name: 'Add Ziaire Williams to the deal, a free agent' }))
    expect(within(lane('Free agents')).getByLabelText('Who picks up Ziaire Williams')).toHaveValue('1')
  })

  it('shows each roster before and after, and who counts, under Roster impact', async () => {
    const user = userEvent.setup()
    renderPage()
    await twoTeams(user)
    await user.click(screen.getByRole('tab', { name: 'Roster impact' }))
    expect(screen.getByText('3 of 3 count')).toBeInTheDocument()
    expect(screen.getByText('2 of 2 count')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Who counts on Trust the process/ }))
    const roster = screen.getByRole('region', { name: 'Trade analysis' })
    const grid = roster.querySelector('.tm-rgrid')
    expect(grid).toBeTruthy()
    expect([...grid!.children].map(el => el.className)).toEqual(['tm-rtable', 'tm-cwp'])
    // Who counts rows look like the player lists: info line and the stat strip.
    const whoCounts = screen.getByRole('region', { name: 'Who counts on Trust the process' })
    expect(within(whoCounts).getByLabelText('Josh Giddey, per game').querySelectorAll('.tm-tile')).toHaveLength(9)
    expect(within(whoCounts).getAllByText(/^BOS · SF · #\d+ · 30\.0 MIN · 10 GP$/).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('checkbox', { name: 'Josh Giddey counts before the deal' }))
    expect(screen.getByText('2 of 3 count')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByText('3 of 3 count')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Side by side' }))
    expect(screen.getByRole('table', { name: 'Category comparison' })).toBeInTheDocument()
  })

  it('drag and drop: a player in the deal dropped on another team goes there; on his own team he leaves', async () => {
    const user = userEvent.setup()
    renderPage()
    await twoTeams(user)
    await user.type(screen.getByLabelText('Search any player in the league to add'), 'maxey')
    await user.click(screen.getByRole('checkbox', { name: "Add Tyrese Maxey to the deal, from Khachapuri's" }))
    const row = () => within(lane('Trust the process')).getByLabelText('Where Domantas Sabonis goes').closest('.tm-mv')!
    fireEvent.dragStart(row(), { dataTransfer: { setData: () => {}, effectAllowed: '' } })
    fireEvent.dragOver(lane("Khachapuri's"), { dataTransfer: { dropEffect: '' } })
    fireEvent.drop(lane("Khachapuri's"), { dataTransfer: {} })
    await waitFor(() => expect(within(lane('Trust the process')).getByLabelText('Where Domantas Sabonis goes')).toHaveValue('3'))

    fireEvent.dragStart(row(), { dataTransfer: { setData: () => {}, effectAllowed: '' } })
    fireEvent.dragOver(lane('Trust the process'), { dataTransfer: { dropEffect: '' } })
    fireEvent.drop(lane('Trust the process'), { dataTransfer: {} })
    await waitFor(() => expect(within(lane('Trust the process')).queryByLabelText('Where Domantas Sabonis goes')).not.toBeInTheDocument())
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
    expect(within(lane('Trust the process')).getByLabelText('Where Jayson Tatum goes')).toHaveValue('2')
  })

  it('keeps a 0-GP rostered player in the team\'s list after a period switch', async () => {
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
    await user.selectOptions(await screen.findByLabelText('Choose a team'), '1')
    expect(within(lane('Trust the process')).getByText('Idle Guard')).toBeInTheDocument()
    expect(within(lane('Trust the process')).getByText('BOS · SF · 0.0 MIN · 0 GP')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Last 7' }))
    await user.click(await within(lane('Trust the process')).findByLabelText('Add players to send...'))
    expect(await within(lane('Trust the process')).findByText('Idle Guard')).toBeInTheDocument()
    expect(within(lane('Trust the process')).getAllByRole('checkbox')).toHaveLength(4)
  })

  it('keeps Trade Analyzer weights to this page until they are saved to Settings', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('button', { name: /Category weights: even/ })
    await user.click(screen.getByRole('button', { name: /Category weights: even/ }))
    await user.click(screen.getAllByRole('button', { name: 'punt' })[0])
    const saved = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null')
    await waitFor(() => expect(saved('fw:trade.pageWeights')).toMatchObject({ 'FG%': 0 }))
    expect(saved('fw:playerRankings.weights')['FG%']).toBe(1)

    await user.click(screen.getByRole('button', { name: 'Save to global' }))
    expect(saved('fw:playerRankings.weights')['FG%']).toBe(0)
    expect(saved('fw:trade.pageWeights')).toBeNull()
  })

  it('shows team, position, rank, minutes and GP in the lists and the league search', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Choose a team'), '1')
    const own = within(lane('Trust the process'))
    expect(own.getAllByText(/^BOS · SF · #\d+ · 30\.0 MIN · 10 GP$/).length).toBe(3)
    expect(own.queryByText(/PTS, /)).not.toBeInTheDocument()
    await user.click(own.getByRole('button', { name: 'Done' }))

    await user.selectOptions(screen.getByLabelText('Trade with'), String(-1))
    expect(within(lane('Free agents')).getByText(/^BOS · SF · #\d+ · 30\.0 MIN · 10 GP$/)).toBeInTheDocument()
    await user.click(within(lane('Free agents')).getByRole('button', { name: 'Done' }))

    await user.type(screen.getByLabelText('Search any player in the league to add'), 'tatum')
    const searchRow = screen.getByRole('checkbox', { name: 'Add Jayson Tatum to the deal, from Trust the process' }).closest('li')
    expect(searchRow).toHaveTextContent(/BOS · SF · #\d+ · 30\.0 MIN · 10 GP/)
    expect(searchRow).toHaveTextContent('Trust the process')
  })

  it('shows each player\'s categories as tiles coloured by Z, a punted one grey and struck through', async () => {
    localStorage.setItem('fw:playerRankings.weights', JSON.stringify({ 'FG%': 1, 'FT%': 1, '3PM': 1, REB: 1, AST: 1, STL: 1, BLK: 0, PTS: 1 }))
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Choose a team'), '1')
    const tiles = within(lane('Trust the process')).getByLabelText('Jayson Tatum, per game')
    const cells = tiles.querySelectorAll('.tm-tile')
    expect(cells).toHaveLength(9)
    expect([...cells].map(c => c.querySelector('i')?.textContent)).toEqual([...CATS, 'Z'])
    expect((cells[0] as HTMLElement).style.background).not.toBe('')
    expect(tiles.textContent).not.toMatch(/MIN|GP/)
    expect(cells[6]).toHaveClass('off')
    expect((cells[6] as HTMLElement).style.background).toBe('')
    await user.click(screen.getByRole('checkbox', { name: 'Add Jayson Tatum to the deal, from Trust the process' }))
    // The same strip sits under the player in the deal.
    expect(within(lane('Trust the process')).getByLabelText('Jayson Tatum, per game').closest('.tm-mv')).toBeTruthy()
  })

  it('keeps the injury tag on list and search rows', async () => {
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
    await user.selectOptions(await screen.findByLabelText('Choose a team'), '1')
    expect(within(lane('Trust the process')).getByText('Injured')).toBeInTheDocument()
    await user.click(within(lane('Trust the process')).getByRole('button', { name: 'Done' }))

    await user.type(screen.getByLabelText('Search any player in the league to add'), 'tatum')
    const searchRow = screen.getByRole('checkbox', { name: 'Add Jayson Tatum to the deal, from Trust the process' }).closest('li')
    expect(searchRow).toHaveTextContent('Injured')
  })

  it('keeps league team order and shows no My Team badge when none is chosen', async () => {
    renderPage()
    const first = await screen.findByLabelText('Choose a team')
    expect([...first.querySelectorAll('option')].map(o => o.textContent)).toEqual([
      'Choose a team...', 'Trust the process', 'DORELIT', "Khachapuri's", 'Free agents',
    ])
    expect(screen.queryByText('My Team')).not.toBeInTheDocument()
  })

  it('starts with My team as the first team, on desktop and after Clear', async () => {
    localStorage.setItem('fw:myTeam.id', '2')
    const user = userEvent.setup()
    renderPage()
    expect(await within(await screen.findByRole('region', { name: 'The deal' })).findByRole('region', { name: 'DORELIT' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Choose a team')).not.toBeInTheDocument()
    expect([...screen.getByLabelText('Trade with').querySelectorAll('option')].map(o => o.textContent)).toEqual([
      'Choose a team...', 'Trust the process', "Khachapuri's", 'Free agents',
    ])
    await user.selectOptions(screen.getByLabelText('Trade with'), '1')
    await user.click(within(lane('Trust the process')).getByRole('checkbox', { name: 'Add Domantas Sabonis to the deal, from Trust the process' }))
    await user.click(screen.getByRole('button', { name: 'Clear the deal' }))
    expect(within(deal()).getAllByRole('region').map(el => el.getAttribute('aria-label'))).toEqual(['DORELIT'])
    expect(within(deal()).getByText('1 team · 0 players traded')).toBeInTheDocument()
  })

  it('starts with My team as the first team on the phone', async () => {
    mobile.on = true
    localStorage.setItem('fw:myTeam.id', '2')
    renderPage()
    expect(await screen.findByLabelText('Trade with')).toBeInTheDocument()
    expect(screen.queryByLabelText('Choose a team')).not.toBeInTheDocument()
    expect(within(deal()).getByLabelText('Team')).toHaveValue('2')
    expect(within(deal()).getByLabelText('Add players to send...')).toBeInTheDocument()
  })

  it('on the phone a pick closes the team\'s list and the league search too', async () => {
    mobile.on = true
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Choose a team'), '1')
    await user.click(within(deal()).getByRole('checkbox', { name: 'Add Domantas Sabonis to the deal, from Trust the process' }))
    expect(within(deal()).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(within(deal()).getByRole('button', { name: 'Take Domantas Sabonis out of the deal' })).toBeInTheDocument()

    await user.type(screen.getByLabelText('Search any player in the league to add'), 'maxey')
    await user.click(within(deal()).getByRole('checkbox', { name: "Add Tyrese Maxey to the deal, from Khachapuri's" }))
    expect(within(deal()).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Search any player in the league to add')).toHaveValue('')
  })

  it('a deal handed over by another page is kept, not replaced by My team', async () => {
    localStorage.setItem('fw:myTeam.id', '3')
    renderPage({
      tradePreset: {
        teamA: TEAMS[0], teamB: TEAMS[1],
        playersA: [{ player_name: 'Jayson Tatum', player_id: PLAYERS[0].player_id }],
        playersB: [{ player_name: 'Anthony Edwards', player_id: PLAYERS[3].player_id }],
      },
    })
    expect(await within(await screen.findByRole('region', { name: 'The deal' })).findByText('2 teams · 2 players traded')).toBeInTheDocument()
    expect(within(deal()).queryByRole('region', { name: "Khachapuri's" })).not.toBeInTheDocument()
  })

  it('puts My team first in the deal lanes and destinations, with a My Team badge', async () => {
    localStorage.setItem('fw:myTeam.id', '2')
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Trade with'), '1')
    await user.click(within(lane('Trust the process')).getByRole('checkbox', { name: 'Add Domantas Sabonis to the deal, from Trust the process' }))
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

  it('a team\'s name swaps it for another team', async () => {
    const user = userEvent.setup()
    renderPage()
    await twoTeams(user)
    await user.selectOptions(within(lane('DORELIT')).getByLabelText('Team: DORELIT'), '3')
    expect(within(lane("Khachapuri's")).getByText('← Trust the process')).toBeInTheDocument()
    expect(within(deal()).queryByRole('region', { name: 'DORELIT' })).not.toBeInTheDocument()
  })

  it('Clear starts over', async () => {
    const user = userEvent.setup()
    renderPage()
    await twoTeams(user)
    await user.click(screen.getByRole('button', { name: 'Clear the deal' }))
    expect(within(deal()).getByText('Nothing picked yet')).toBeInTheDocument()
  })
})
