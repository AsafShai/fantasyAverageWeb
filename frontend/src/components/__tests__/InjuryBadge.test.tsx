import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import { espnReturnBody } from '../../utils/injuryBadges'
import { easternToday } from '../../utils/slateWindow'
import InjuryBadge from '../InjuryBadge'

const returnDate = '2027-01-02'

function stubInjuryApis(nextGameDate: string) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
    if (url.includes('/injuries/badges')) {
      return Response.json({
        date: easternToday(),
        badges: [{ player: 'Kawhi Leonard', team: 'TOR', team_name: 'Toronto Raptors', status: 'Out', source: 'espn', injury: '', return_date: returnDate }],
      })
    }
    if (url.includes('/nba/next-games')) {
      return Response.json({
        teams: { TOR: { game_id: '1', date: nextGameDate, start_time: null, opponent_abbreviation: 'BOS', is_home: true } },
      })
    }
    return new Response('not found', { status: 404 })
  }))
}

describe('InjuryBadge', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('tags an ESPN status so it never passes for the NBA report', () => {
    stubInjuryApis('2027-01-05')
    renderWithProviders(<InjuryBadge info={{ player: 'Kawhi Leonard', team: 'TOR', status: 'Out', source: 'espn', injury: '', reason: 'no_game', return_date: returnDate }} />)
    const badge = screen.getByLabelText('Out (ESPN status)')
    expect(badge).toHaveTextContent('ESPN')
    expect(badge).not.toHaveAttribute('title')
  })

  it('opens the ESPN return date on click', async () => {
    const user = userEvent.setup()
    stubInjuryApis('2027-01-05')
    renderWithProviders(<InjuryBadge info={{ player: 'Kawhi Leonard', team: 'TOR', status: 'Out', source: 'espn', injury: '', reason: 'no_game', return_date: returnDate }} />)
    await user.click(screen.getByRole('button', { name: 'Out (ESPN status), return date' }))
    await waitFor(() => {
      expect(screen.getByRole('tooltip')).toHaveTextContent('Kawhi Leonard')
      expect(screen.getByRole('tooltip')).toHaveTextContent(espnReturnBody(returnDate, { today: easternToday(), nextGameDate: '2027-01-05' }))
    })
  })

  it('says next game when the return day is the next game', async () => {
    const user = userEvent.setup()
    stubInjuryApis(returnDate)
    renderWithProviders(<InjuryBadge info={{ player: 'Kawhi Leonard', team: 'TOR', status: 'Out', source: 'espn', injury: '', reason: 'no_game', return_date: returnDate }} />)
    await user.click(screen.getByRole('button', { name: 'Out (ESPN status), return date' }))
    await waitFor(() => {
      expect(screen.getByRole('tooltip')).toHaveTextContent(`Expected back Jan 2nd (next game)`)
    })
  })

  it('shows a report status without the tag, with its source in the tooltip', () => {
    renderWithProviders(<InjuryBadge info={{ player: 'Jalen Brunson', team: 'New York Knicks', status: 'Questionable', source: 'report', injury: 'Ankle', matchup: 'BOS@NYK' }} />)
    const badge = screen.getByText('Questionable')
    expect(badge).not.toHaveTextContent('ESPN')
    expect(badge.getAttribute('title')).toBe('Questionable: Ankle\nNBA report · BOS@NYK')
  })

  it('renders nothing without a status', () => {
    const { container } = renderWithProviders(<InjuryBadge info={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
