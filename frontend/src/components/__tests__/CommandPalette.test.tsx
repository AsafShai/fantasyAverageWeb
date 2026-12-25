import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import { localClock } from '../boxScores/tipTime'
import CommandPalette from '../CommandPalette'

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return (input as Request).url
}

const player = (name: string, id: number | null) => ({
  player_name: name, pro_team: 'PHL', positions: ['C'], stats: {}, team_id: 1, status: 'ONTEAM', player_id: id, fantasy_team_name: 'Team One',
})

describe('CommandPalette images', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      if (url.includes('/players/')) {
        return jsonResponse({ players: [player('Joel Embiid', 3059318), player('Joel Nobody', null)], total_count: 2, page: 1, limit: 1200, has_more: false })
      }
      if (url.includes('/nba-teams')) return jsonResponse([{ team_id: '20', abbreviation: 'PHL', team_name: 'Philadelphia 76ers' }])
      if (url.includes('/teams/')) return jsonResponse([])
      return new Response('not found', { status: 404 })
    }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows player headshots and NBA team logos, the icon when there is no image', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CommandPalette isOpen onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: 'Search' })
    await user.type(within(dialog).getByPlaceholderText(/Search players/), 'joel')
    const embiid = (await within(dialog).findByText('Embiid', { exact: false })).closest('div.flex')!
    expect(embiid.querySelector('img')).toHaveAttribute('src', expect.stringContaining('/headshots/nba/players/full/3059318.png'))
    // No ESPN id: no headshot to show, the icon stays.
    const nobody = within(dialog).getByText('Nobody', { exact: false }).closest('div.flex')!
    expect(nobody.querySelector('img')).toBeNull()
    expect(nobody).toHaveTextContent('🏀')

    await user.clear(within(dialog).getByPlaceholderText(/Search players/))
    await user.type(within(dialog).getByPlaceholderText(/Search players/), '76ers')
    const team = (await within(dialog).findByText('76ers', { exact: false })).closest('div.flex')!
    const logo = team.querySelector('img')!
    expect(logo).toHaveAttribute('src', expect.stringContaining('/teamlogos/nba/500/phi.png'))

    // A logo that fails to load falls back to the icon.
    fireEvent.error(logo)
    expect(team.querySelector('img')).toBeNull()
    expect(team).toHaveTextContent('🏟️')
  })

  it('is a combobox: the arrows move the marked result, and Enter in the field opens it', async () => {
    const user = userEvent.setup()
    const onNavigate = vi.fn()
    renderWithProviders(<CommandPalette isOpen onClose={() => {}} onNavigate={onNavigate} />)
    const field = screen.getByRole('combobox', { name: 'Search players, teams, pages' })
    expect(field).toHaveFocus()
    await user.type(field, 'embiid')
    const row = await screen.findByRole('option', { name: /Embiid/, selected: true })
    expect(field).toHaveAttribute('aria-activedescendant', row.id)
    expect(screen.getByRole('listbox', { name: 'Search results' })).toContainElement(row)
    // Enter on the close button closes; it does not open the marked result.
    await user.tab()
    await user.keyboard('{Enter}')
    expect(onNavigate).not.toHaveBeenCalled()
    await user.click(field)
    await user.keyboard('{Enter}')
    expect(onNavigate).toHaveBeenCalledWith('/player/3059318')
  })
})

describe('CommandPalette next game', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('shows it as plain text: the row still opens the player', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-23T17:00:00Z'), toFake: ['Date'] })
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      if (url.includes('/players/')) {
        return jsonResponse({
          players: [player('Joel Embiid', 3059318), { ...player('Joel Tomorrow', 5), pro_team: 'BOS' }, { ...player('Joel Free', 6), pro_team: 'FA' }],
          total_count: 3, page: 1, limit: 1200, has_more: false,
        })
      }
      if (url.includes('/nba/next-games')) {
        return jsonResponse({ teams: {
          PHL: { game_id: '1', date: '2026-12-23', start_time: '2026-12-24T03:30:00Z', opponent_abbreviation: 'LAC', is_home: false },
          BOS: { game_id: '2', date: '2026-12-25', start_time: '2026-12-26T01:00:00Z', opponent_abbreviation: 'LAL', is_home: true },
        } })
      }
      return new Response('not found', { status: 404 })
    }))
    const user = userEvent.setup()
    renderWithProviders(<CommandPalette isOpen onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: 'Search' })
    await user.type(within(dialog).getByPlaceholderText(/Search players/), 'joel')
    const row = async (name: string) => (await within(dialog).findByText(name, { exact: false })).closest('div.flex')!
    expect(await within(dialog).findByText('Tonight @ LAC')).toBeInTheDocument()
    expect(await row('Embiid')).toHaveTextContent(`Tonight @ LAC${localClock('2026-12-24T03:30:00Z')}`)
    expect(await row('Tomorrow')).toHaveTextContent('Fri, Dec 25 vs LAL')
    expect(await row('Free')).not.toHaveTextContent(/vs|@/)
    expect(within(dialog).queryByRole('link')).toBeNull()
  })
})

describe('CommandPalette injury badges', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      if (url.includes('/injuries/badges')) {
        return jsonResponse({
          date: '2026-01-01',
          badges: [{ player: 'Kyle Kuzma', team: 'Milwaukee Bucks', team_name: 'Milwaukee Bucks', status: 'Probable', source: 'report', injury: 'Ankle' }],
        })
      }
      if (url.includes('/players/')) {
        // ESPN's injured flag still set from his earlier Out status.
        return jsonResponse({ players: [{ ...player('Kyle Kuzma', 3134907), injured: true }, { ...player('Kuz Healthy', 1), injured: true }], total_count: 2, page: 1, limit: 1200, has_more: false })
      }
      if (url.includes('/nba-teams')) return jsonResponse([])
      if (url.includes('/teams/')) return jsonResponse([])
      return new Response('not found', { status: 404 })
    }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("shows today's injury report status, not the stale injured flag", async () => {
    const user = userEvent.setup()
    renderWithProviders(<CommandPalette isOpen onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: 'Search' })
    await user.type(within(dialog).getByPlaceholderText(/Search players/), 'kuz')
    const kuzma = (await within(dialog).findByText('Kyle', { exact: false })).closest('div.flex')!
    const badge = await within(kuzma as HTMLElement).findByText('Probable')
    // Injuries page colors: Probable is blue.
    expect(badge).toHaveClass('bg-chip-blue', 'text-on-chip-blue')
    expect(within(dialog).queryByText('OUT')).toBeNull()
  })
})
