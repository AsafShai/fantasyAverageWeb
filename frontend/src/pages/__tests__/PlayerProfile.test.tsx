import { Route, Routes } from 'react-router'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import PlayerProfile from '../PlayerProfile'
import type { NbaPlayerBio } from '../../types/api'

vi.mock('../../mobile/flag', () => ({ useMobileRedesign: () => false }))

const bio: NbaPlayerBio = {
  id: '1',
  display_name: 'Test Player',
  team: 'Boston Celtics',
  team_abbr: 'BOS',
  conference: 'East',
  division: 'Atlantic',
  position: 'PG',
  photo_url: null,
  height: null,
  nationality: null,
  age: null,
  jersey_number: null,
}

vi.mock('../../hooks/usePlayerProfileData', async () => {
  const actual = await vi.importActual<typeof import('../../hooks/usePlayerProfileData')>('../../hooks/usePlayerProfileData')
  return {
    ...actual,
    usePlayerProfileData: () => ({
      bio,
      bioError: undefined,
      bioLoading: false,
      statsResponse: undefined,
      statsError: undefined,
      statsLoading: false,
      statsFetching: false,
      allPlayers: undefined,
      allPlayersLoading: false,
      fantasyEntry: undefined,
      periodPlayersFetching: false,
      apiCategories: [],
      rankCategories: [],
      rankSummary: null,
      periodLabel: 'Full Season',
    }),
  }
})

const renderProfile = () =>
  renderWithProviders(
    <Routes>
      <Route path="/player/:playerId" element={<PlayerProfile />} />
    </Routes>,
    { route: '/player/1' },
  )

describe('PlayerProfile next game', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('links to the box score of his next game', async () => {
    // On the game's own day the link says Tonight instead of the date.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T18:00:00Z') })
    vi.stubGlobal('fetch', vi.fn(async (input: Request) => input.url.includes('/nba/next-games')
      ? Response.json({ teams: { BOS: { game_id: '401', date: '2026-12-25', start_time: null, opponent_abbreviation: 'LAL', is_home: false } } })
      : new Response('not found', { status: 404 })))
    renderProfile()
    const link = await screen.findByRole('link', { name: 'Next game: Fri, Dec 25 @ LAL. Open box score' })
    expect(link).toHaveAttribute('href', '/box-scores?date=2026-12-25&game=401')
  })
})

describe('PlayerProfile tabs', () => {
  it('opens on Stats and shows the game log only after Games is selected', async () => {
    const user = userEvent.setup()
    renderProfile()

    expect(screen.getByRole('tab', { name: 'Stats', selected: true })).toBeInTheDocument()
    expect(screen.getByText(/Time frame/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Previous Seasons/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Game log' })).toBeNull()
    expect(screen.queryByRole('heading', { name: /League History/ })).toBeNull()

    await user.click(screen.getByRole('tab', { name: 'Games' }))

    expect(screen.getByRole('heading', { name: 'Game log' })).toBeInTheDocument()
    expect(screen.queryByText(/Time frame/)).toBeNull()
    expect(screen.queryByRole('heading', { name: /Previous Seasons/ })).toBeNull()

    await user.click(screen.getByRole('tab', { name: 'Shooting' }))

    // the Shooting tab follows the same time frame, against last season
    expect(screen.getByText(/Shooting, compared to last season/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Previous Seasons/ })).toBeNull()

    await user.click(screen.getByRole('tab', { name: 'Fantasy' }))

    expect(screen.queryByText(/Time frame/)).toBeNull()

    expect(screen.getByRole('heading', { name: /League History/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Previous Seasons/ })).toBeNull()
  })
})
