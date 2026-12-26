import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MyTeamProvider } from '../../../context/MyTeamContext'
import { renderWithProviders } from '../../../test/helpers'
import type { InjuryBadgeInfo } from '../../../types/injury'
import type { BenchedStar } from '../../../utils/benchedStars'
import BenchedStars from '../BenchedStars'

let mobile = false
vi.mock('../../../mobile/flag', () => ({ useMobileRedesign: () => mobile }))

let state: { benched: BenchedStar[] | null; isError: boolean }
vi.mock('../../../hooks/useBenchedStars', () => ({ useBenchedStars: () => state }))

const star = (id: number, name: string, teamId: number, seasonRank: number, monthRank: number, status?: string): BenchedStar => ({
  player: { player_id: id, player_name: name, pro_team: 'GSW', positions: ['PG'], team_id: teamId, status: 'ONTEAM', stats: {} } as unknown as BenchedStar['player'],
  game: { game_id: '1', date: '2026-12-23', start_time: null, opponent_abbreviation: 'LAC', is_home: false },
  injury: status ? { player: name, team: 'GSW', status, source: 'report', injury: 'Ankle' } as InjuryBadgeInfo : null,
  seasonRank, monthRank,
})

const card = () => screen.getByRole('region', { name: 'Benched stars' })
const headers = () => within(card()).queryAllByRole('heading', { level: 3 }).map(h => h.textContent)
const renderCard = () => renderWithProviders(<MyTeamProvider><BenchedStars /></MyTeamProvider>)

beforeEach(() => {
  mobile = false
  localStorage.clear()
  localStorage.setItem('fw:myTeam.id', '2')
  state = {
    benched: [star(1, 'Steph', 1, 5, 6, 'Questionable'), star(2, 'Bones', 2, 137, 47), star(3, 'Deep', 3, 70, 90)],
    isError: false,
  }
  vi.stubGlobal('fetch', vi.fn(async (input: Request) => input.url.includes('/teams/')
    ? Response.json([{ team_id: 1, team_name: 'Rowdy' }, { team_id: 2, team_name: 'Mine' }, { team_id: 3, team_name: 'Third' }])
    : new Response('not found', { status: 404 })))
})
afterEach(() => vi.unstubAllGlobals())

describe.each([['desktop', false], ['phone', true]])('Benched stars (%s)', (_, isMobile) => {
  beforeEach(() => { mobile = isMobile })

  it('groups by fantasy team, mine first, and shows why each player is there', async () => {
    renderCard()
    await waitFor(() => expect(headers()).toEqual(['MineMy Team1 player', 'Rowdy1 player']))
    expect(card()).toHaveTextContent('On the bench with a game tonight: top 50 this season or over the last 30 days.')
    const steph = within(card()).getByRole('link', { name: 'Steph' }).closest('li')!
    expect(steph).toHaveTextContent('GSW · PG · @ LAC')
    expect(steph).toHaveTextContent('Season#5Last 30#6')
    expect(steph).toHaveTextContent(isMobile ? 'Q' : 'Questionable')
    // Only the rank that earned the spot is marked.
    const bones = within(card()).getByRole('link', { name: 'Bones' }).closest('li')!
    expect([...bones.querySelectorAll('b.text-link-strong')].map(e => e.textContent)).toEqual(['#47'])
  })

  it('is marked when its ranks follow the weights in Settings', () => {
    localStorage.setItem('fw:playerRankings.weights', JSON.stringify({ PTS: 0 }))
    renderCard()
    expect(within(card()).getByRole('button', { name: 'Uses your category weights' })).toBeInTheDocument()
  })

  it('filters by rank, period and fantasy team', async () => {
    const user = userEvent.setup()
    renderCard()
    await waitFor(() => expect(headers()).toHaveLength(2))
    await user.selectOptions(screen.getByLabelText('Rank'), 'Top 75')
    expect(headers()).toHaveLength(3)
    expect(screen.getByRole('option', { name: 'All teams (3)' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Rowdy (1)' })).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Rank period'), 'Season')
    expect(headers()).toEqual(['Rowdy1 player', 'Third1 player'])
    expect(card()).toHaveTextContent('top 75 this season.')

    await user.selectOptions(screen.getByLabelText('Fantasy team'), '2')
    expect(card()).toHaveTextContent('Mine has no star on the bench tonight.')
  })

  it('folds from its title to a one-line summary, and stays folded', async () => {
    const user = userEvent.setup()
    const { unmount } = renderCard()
    await user.click(screen.getByRole('button', { name: 'Benched stars', expanded: true }))
    expect(screen.getByRole('button', { name: 'Benched stars 2 players on 2 teams tonight', expanded: false })).toBeInTheDocument()
    expect(screen.queryByLabelText('Rank')).toBeNull()
    unmount()
    renderCard()
    expect(screen.getByRole('button', { name: /Benched stars/, expanded: false })).toBeInTheDocument()
  })
})

it('says when there is nobody, still loading, or no data', () => {
  state = { benched: [], isError: false }
  const { unmount } = renderCard()
  expect(card()).toHaveTextContent('No star on the bench tonight.')
  unmount()
  state = { benched: null, isError: false }
  const loading = renderCard()
  expect(screen.getByRole('status')).toHaveTextContent('Loading lineups…')
  loading.unmount()
  state = { benched: null, isError: true }
  renderCard()
  expect(screen.getByRole('status')).toHaveTextContent('Tonight’s lineups are not available right now.')
})
