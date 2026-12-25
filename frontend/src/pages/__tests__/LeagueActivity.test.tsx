import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import { MyTeamProvider } from '../../context/MyTeamContext'
import type { Pickup } from '../../types/activity'
import fixture from '../../test/fixtures/leagueActivity2026.json'
import { Route, Routes, useLocation } from 'react-router'
import LeagueActivity from '../LeagueActivity'

/** Every cell of a row in order, the row's header (the name) included. */
const cellsOf = (row: Element) => [...row.querySelectorAll<HTMLElement>('th, td')]

// The fixture is the backend's own output for the trimmed real 2025-26 data:
// the 2026-03-17 trade between teams 1 and 8 (ASAF and DOR).

function stubApi(activity: object = fixture) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.includes('/league/activity')) return Response.json(activity)
      if (url.includes('/teams/')) {
        return Response.json(fixture.teams.map(t => ({ team_id: t.team_id, team_name: t.name })))
      }
      return new Response('not found', { status: 404 })
    }),
  )
}

function TradeStateProbe() {
  return <pre data-testid="trade-state">{JSON.stringify(useLocation().state)}</pre>
}

function renderPage(route = '/activity') {
  return renderWithProviders(
    <MyTeamProvider>
      <Routes>
        <Route path="/activity" element={<LeagueActivity />} />
        <Route path="/trade" element={<TradeStateProbe />} />
      </Routes>
    </MyTeamProvider>,
    { route },
  )
}

describe('League Activity page', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('fw:myTeam.id', '1')
    stubApi()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('lists every move with counts and highlights my team', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText(new RegExp(`^${fixture.moves.length} moves`))).toBeInTheDocument())
    expect(screen.getByText(/· 1 trade$/)).toBeInTheDocument()

    const tradeRow = screen.getByRole('link', { name: 'View trade' }).closest('li') as HTMLElement
    await waitFor(() => expect(tradeRow).toHaveAttribute('data-mine', 'true'))
    const asaf = within(tradeRow).getByRole('group', { name: /Asaf's Astounding Team received/ })
    expect(within(asaf).getByRole('link', { name: 'Bam Adebayo' })).toBeInTheDocument()
    expect(within(asaf).getByRole('link', { name: 'John Collins' })).toBeInTheDocument()
    const dor = within(tradeRow).getByRole('group', { name: '50 Shades of Shai received' })
    expect(within(dor).getByRole('link', { name: 'Evan Mobley' })).toBeInTheDocument()
    expect(within(tradeRow).queryByRole('group', { name: 'Released' })).not.toBeInTheDocument()
  })

  it('filters the feed by type', async () => {
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(screen.getByText(new RegExp(`^${fixture.moves.length} moves`))).toBeInTheDocument())

    await user.selectOptions(screen.getByLabelText('Type'), 'trade')
    expect(screen.getAllByRole('link', { name: 'View trade' })).toHaveLength(1)
    expect(screen.queryByText(/^Added$/)).not.toBeInTheDocument()
  })

  it('shows what each side got, with GP, and lets me leave a player out', async () => {
    const user = userEvent.setup()
    renderPage('/activity?tab=trades')
    await waitFor(() => expect(screen.getByText("Asaf's Astounding Team received")).toBeInTheDocument())

    const gpRow = () => screen.getByRole('rowheader', { name: 'GP' }).closest('tr') as HTMLElement
    const [asafGp, dorGp] = cellsOf(gpRow()).filter((_, i) => i === 1 || i === 3)
    const collins = fixture.trades[0].sides[0].received.find(p => p.name === 'John Collins')!
    const adebayo = fixture.trades[0].sides[0].received.find(p => p.name === 'Bam Adebayo')!
    expect(asafGp).toHaveTextContent(String(collins.games_played + adebayo.games_played))
    expect(dorGp).toHaveTextContent(String(fixture.trades[0].sides[1].received[0].games_played))

    await user.click(screen.getByLabelText('Count', { selector: `#count-${fixture.trades[0].id}-${collins.player_id}` }))
    expect(screen.getByText(/Your view: 1 change from the default/)).toBeInTheDocument()
    expect(cellsOf(gpRow())[1]).toHaveTextContent(String(adebayo.games_played))
    expect(JSON.parse(localStorage.getItem('fw:activity.tradeOverrides') ?? '{}')).toEqual({
      [`${fixture.trades[0].id}:${collins.player_id}`]: false,
    })

    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.queryByText(/Your view:/)).not.toBeInTheDocument()
  })

  it('ranks traded players, preserves their rank when searched, and links to the deal', async () => {
    const user = userEvent.setup()
    const trade = fixture.trades[0]
    const secondTrade = {
      ...trade, id: 'later-trade', date: '2026-03-19', accepted_at: '2026-03-19T13:00:00Z',
      sides: [
        { team_id: 1, received: [] },
        { team_id: 8, received: [trade.sides[0].received.find(player => player.name === 'John Collins')!] },
      ],
    }
    stubApi({ ...fixture, trades: [trade, secondTrade] })
    renderPage('/activity?tab=trades')

    await user.click(await screen.findByRole('link', { name: 'Most traded' }))
    const leaderboard = screen.getByRole('list', { name: 'Players ranked by completed trades' })
    const rows = within(leaderboard).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('John Collins')
    expect(rows[0]).toHaveTextContent('2 trades')
    expect(rows[0]).toHaveTextContent('Mar 19')
    expect(within(leaderboard).queryByRole('link', { name: 'Paul Reed' })).not.toBeInTheDocument()
    expect(within(rows[0]).getByRole('link', { name: 'John Collins' })).toHaveAttribute('href', '/player/3908845')

    const search = screen.getByRole('searchbox', { name: 'Search traded players' })
    await user.type(search, 'bam')
    expect(within(leaderboard).getAllByRole('listitem')).toHaveLength(1)
    expect(within(leaderboard).getByLabelText('Rank 2')).toBeInTheDocument()
    await user.type(search, 'zz')
    expect(screen.getByText('No traded players match your search.')).toBeVisible()
    await user.clear(search)

    const expand = screen.getByRole('button', { name: 'Show trades for John Collins, 2 trades' })
    await user.click(expand)
    const timeline = screen.getByRole('list', { name: 'Trade history for John Collins' })
    expect(within(timeline).getAllByRole('listitem').map(row => row.querySelector('time')?.dateTime))
      .toEqual(['2026-03-17', '2026-03-19'])
    expect(timeline).toHaveTextContent("Asaf's Astounding Team")
    expect(timeline).toHaveTextContent('50 Shades of Shai')
    const originalDeal = within(timeline).getAllByRole('link', { name: /View deal/ })[0]
    expect(originalDeal).toHaveAttribute('href', `/activity?tab=trades&trade=${trade.id}#trade-detail`)
    await user.click(originalDeal)
    expect(screen.getByRole('link', { name: 'Trade history' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { name: 'ASAF ⇄ DOR' })).toBeVisible()
  })

  it('shows an empty leaderboard when no completed trades exist', async () => {
    stubApi({ ...fixture, trades: [] })
    renderPage('/activity?tab=trades&view=most-traded')
    expect(await screen.findByText('No players have been traded this season.')).toBeVisible()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Most traded' })).toHaveAttribute('aria-current', 'page')
  })

  it('leaves the open-spot pickup out until I tick it', async () => {
    const user = userEvent.setup()
    renderPage('/activity?tab=trades')
    await waitFor(() => expect(screen.getByText(/Open roster spot:/)).toBeInTheDocument())

    const spot = fixture.trades[0].open_roster_spot!
    const box = screen.getByLabelText('Count', { selector: `#count-${fixture.trades[0].id}-open_spot` })
    expect(box).not.toBeChecked()
    const dorGp = () => cellsOf(screen.getByRole('rowheader', { name: 'GP' }).closest('tr') as HTMLElement)[3]
    const before = Number(dorGp().textContent)
    await user.click(box)
    expect(Number(dorGp().textContent)).toBe(before + spot.stint.games_played)
  })

  it('switches between totals and per-game and remembers the choice', async () => {
    const user = userEvent.setup()
    renderPage('/activity?tab=trades')
    await waitFor(() => expect(screen.getByText('What each side got')).toBeInTheDocument())

    const ptsCell = () => cellsOf(screen.getByRole('rowheader', { name: 'PTS' }).closest('tr') as HTMLElement)[3]
    const mobley = fixture.trades[0].sides[1].received[0]
    expect(ptsCell()).toHaveTextContent(String(Math.round(mobley.totals.PTS)))

    await user.click(screen.getAllByRole('button', { name: 'Per Game' })[0])
    expect(ptsCell()).toHaveTextContent((mobley.totals.PTS / mobley.games_played).toFixed(1))
    expect(localStorage.getItem('fw:activity.statMode')).toBe('"per_game"')
  })

  it('opens the trade tree for one side', async () => {
    const user = userEvent.setup()
    renderPage('/activity?tab=trades')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tree for ASAF' })).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Tree for ASAF' }))
    expect(screen.getByRole('heading', { name: /ASAF ⇄ DOR · Mar 17/ })).toBeInTheDocument()
    expect(screen.getByText('Sent to DOR').nextElementSibling).toHaveTextContent('Evan Mobley')
    expect(screen.getByText('Got from DOR').nextElementSibling).toHaveTextContent('Bam Adebayo, John Collins')
    expect(screen.getByText(/2 players · 18 GP for ASAF/)).toBeInTheDocument()
    expect(screen.getByText('On ASAF at season end')).toBeInTheDocument()
    expect(screen.getByText(/DOR picked him up Mar 30/)).toBeInTheDocument()
  })

  it('opens the tree on my side when my team was in the trade', async () => {
    localStorage.setItem('fw:myTeam.id', '8')
    const user = userEvent.setup()
    renderPage(`/activity?tab=tree&trade=${fixture.trades[0].id}`)

    await waitFor(() => expect(screen.getByRole('heading', { name: /DOR ⇄ ASAF · Mar 17/ })).toBeInTheDocument())
    const follow = screen.getByRole('group', { name: 'Follow' })
    expect(within(follow).getByRole('button', { name: /DOR/ })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(follow).getByRole('button', { name: /ASAF/ }))
    expect(screen.getByRole('heading', { name: /ASAF ⇄ DOR · Mar 17/ })).toBeInTheDocument()
  })

  describe('Pickups', () => {
    const pickup = (over: Partial<Pickup>): Pickup => ({
      player_id: 3908845, name: 'John Collins', kind: 'add', team_id: 1, from_team_id: 8, now_team_id: 4,
      start: '2025-12-10', end: '2026-01-12', exit: 'traded', games_played: 10, totals: { PTS: 150 }, rank: 40, z: 0.6, ...over,
    })
    const pickups = [
      pickup({ start: '2025-11-01', end: '2025-11-09', exit: 'released', from_team_id: null, games_played: 4, totals: { PTS: 40 }, rank: 90, z: 0.1 }),
      pickup({}),
      pickup({ player_id: 4278562, name: 'Paul Reed', kind: 'waiver', team_id: 8, now_team_id: null, exit: 'released', games_played: 5, totals: { PTS: 100 }, rank: 45, z: 0.9 }),
      pickup({ player_id: 9, name: 'Two Games', games_played: 2, rank: 1, z: 2 }),
    ]
    const table = () => screen.getByRole('table')
    const names = () => within(table()).getAllByRole('row').slice(1).map(r => within(r).getByRole('link').querySelector('strong')?.textContent)

    beforeEach(() => stubApi({ ...fixture, pickups }))

    it('shows one row per player from 3 games up, best z-score first (not best rank), with the team he is on now', async () => {
      renderPage('/activity?tab=released') // the tab's old address
      expect(await screen.findByRole('heading', { name: 'Pickups' })).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: 'Pickups', selected: true })).toBeInTheDocument()
      expect(names()).toEqual(['Paul Reed', 'John Collins'])
      expect(within(table()).getByRole('columnheader', { name: /Z-score/ })).toHaveAttribute('aria-sort', 'descending')
      expect(screen.getByText('2 players')).toBeInTheDocument()

      const collins = within(table()).getByRole('row', { name: /John Collins/ })
      expect(collins).toHaveTextContent('#40Dec 10 – Jan 12, traded')
      expect(collins).toHaveTextContent('2 pickups')
      expect(collins).toHaveTextContent('Free-agent addAsaf\'s Astounding TeamPreviously on DOR')
      expect(collins).toHaveTextContent('Traded Jan 12')
      expect(within(collins).getByText('15.0')).toBeInTheDocument()
      const reed = within(table()).getByRole('row', { name: /Paul Reed/ })
      expect(reed).toHaveTextContent('Waiver claim')
      expect(reed).toHaveTextContent('Free agentReleased Jan 12')
    })

    it('switches to every pickup and to totals, filters and sorts', async () => {
      const user = userEvent.setup()
      renderPage('/activity?tab=pickups')
      await screen.findByRole('heading', { name: 'Pickups' })

      await user.click(screen.getByRole('radio', { name: 'Every pickup' }))
      expect(names()).toEqual(['Paul Reed', 'John Collins', 'John Collins'])
      expect(screen.getByText('3 pickups')).toBeInTheDocument()
      await user.click(screen.getByRole('radio', { name: 'Totals' }))
      expect(within(table()).getByText('150')).toBeInTheDocument()

      const after = screen.getByRole('group', { name: 'What happened after' })
      expect(within(after).getAllByRole('button').map(b => b.textContent)).toEqual(['All 3', 'Still there 0', 'Traded 1', 'Released 2'])
      await user.click(within(after).getByRole('button', { name: 'Traded 1' }))
      expect(names()).toEqual(['John Collins'])
      await user.click(within(after).getByRole('button', { name: 'All 3' }))

      await user.click(within(table()).getByRole('button', { name: 'PTS' }))
      expect(within(table()).getByRole('columnheader', { name: /PTS/ })).toHaveAttribute('aria-sort', 'descending')
      expect(names()).toEqual(['John Collins', 'Paul Reed', 'John Collins'])

      await user.selectOptions(screen.getByLabelText('Min games'), '10')
      await user.selectOptions(screen.getByLabelText('Pickup type'), 'waiver')
      expect(screen.getByRole('heading', { name: 'No pickups match' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Clear filters' }))
      expect(names()).toHaveLength(4)
    })

    it('says so when nobody was picked up yet', async () => {
      stubApi({ ...fixture, pickups: [] })
      renderPage('/activity?tab=pickups')
      expect(await screen.findByRole('heading', { name: 'No pickups yet' })).toBeInTheDocument()
    })
  })

  it('lists pending trades in their own tab with a count and countdown', async () => {
    const processes = new Date(Date.now() + 22 * 3600_000 + 5 * 60_000).toISOString()
    stubApi({
      ...fixture,
      pending_trades: [{
        id: 'p1', proposed_by: 1, proposed_at: '2026-10-26T08:57:37Z', accepted_at: '2026-10-26T09:01:23Z',
        processes_at: processes, approvals: 1, vetoes: 0,
        sides: [
          { team_id: 1, received: [{ player_id: 4066354, name: 'Payton Pritchard' }] },
          { team_id: 8, received: [{ player_id: 3064290, name: 'Aaron Gordon' }] },
        ],
      }],
    })
    const user = userEvent.setup()
    renderPage()
    const tab = await screen.findByRole('tab', { name: 'Pending trades (1)' })
    await user.click(tab)
    const card = (await screen.findByRole('heading', { name: /Pending trade:/ })).closest('li') as HTMLElement
    expect(within(card).getByRole('link', { name: 'Payton Pritchard' })).toBeInTheDocument()
    expect(within(card).getByText('Processes in 22h')).toBeInTheDocument()
    expect(within(card).getByText('1 approve · 0 veto')).toBeInTheDocument()
    await waitFor(() => expect(card).toHaveAttribute('data-mine', 'true'))

    // The preview opens the analyzer with each team giving up what the other receives.
    await user.click(within(card).getByRole('link', { name: 'Preview in Trade Analyzer' }))
    const preset = JSON.parse((await screen.findByTestId('trade-state')).textContent ?? '{}').tradePreset
    expect(preset).toEqual({
      teamA: { team_id: 1, team_name: fixture.teams.find(t => t.team_id === 1)!.name },
      teamB: { team_id: 8, team_name: fixture.teams.find(t => t.team_id === 8)!.name },
      playersA: [{ player_name: 'Aaron Gordon', player_id: 3064290 }],
      playersB: [{ player_name: 'Payton Pritchard', player_id: 4066354 }],
    })
  })

  it('explains the pending tab when nothing is pending', async () => {
    renderPage('/activity?tab=pending')
    expect(await screen.findByText(/No pending trades/)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Pending trades' })).toBeInTheDocument()
  })

  it('shows an error when the activity cannot load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })))
    renderPage()
    await waitFor(() => expect(screen.getByText(/Failed to load league activity|down/)).toBeInTheDocument())
  })
})

describe('League Activity and the category weights', () => {
  beforeEach(() => {
    localStorage.clear()
    stubApi()
  })
  afterEach(() => vi.unstubAllGlobals())

  const asked = () => vi.mocked(fetch).mock.calls
    .map(([input]) => new URL(input instanceof Request ? input.url : String(input), 'http://site'))
    .filter(url => url.pathname.endsWith('/league/activity'))

  it('asks for the plain feed while every category counts the same', async () => {
    renderPage('/activity?tab=pickups')
    await waitFor(() => expect(asked()).toHaveLength(1))
    expect(asked()[0].search).toBe('')
    expect(screen.queryByTestId('your-weights')).toBeNull()
  })

  it('tells the server the weights from Settings and names them where a value is shown', async () => {
    localStorage.setItem('fw:playerRankings.weights', JSON.stringify({ 'FT%': 0, AST: 1.3, PTS: 1 }))
    renderPage('/activity?tab=pickups')
    expect(await screen.findByTestId('your-weights')).toHaveTextContent('Your weights: FT% punt · AST 1.3')
    expect(asked().map(url => url.searchParams.get('weights'))).toEqual(['AST:1.3,FT%:0'])
  })
})
