import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/helpers'
import type { LeagueActivity } from '../../../types/activity'
import MobileActivityFeed from '../MobileActivityFeed'

vi.mock('../../flag', () => ({ useMobileRedesign: () => true }))

const ACTIVITY = {
  season_id: 2027, season_over: false, latest_date: '2026-11-06', categories: [], trades: [], released: [], last_updated: '',
  teams: [
    { team_id: 1, name: "Asaf's Astounding Team", abbrev: 'LA' },
    { team_id: 2, name: 'DORELIT', abbrev: 'DOR' },
  ],
  moves: [
    { id: 'a', kind: 'add', at: '2026-11-06T17:51:00Z', team_id: 1, other_team_id: null, trade_id: null, added: [{ player_id: 1, name: 'Terrence Shannon Jr.' }], dropped: [{ player_id: 2, name: 'Collin Gillespie' }] },
    { id: 'b', kind: 'waiver', at: '2026-11-06T15:08:00Z', team_id: 2, other_team_id: null, trade_id: null, added: [{ player_id: 3, name: "Ja'Kobe Walter" }], dropped: [{ player_id: 4, name: 'Jakob Poeltl' }] },
    { id: 'c', kind: 'trade', at: '2026-11-05T15:00:00Z', team_id: 1, other_team_id: 2, trade_id: 't1', added: [{ player_id: 5, name: 'Jared McCain' }], dropped: [{ player_id: 6, name: 'Charles Bassey' }] },
  ],
} as unknown as LeagueActivity

describe('MobileActivityFeed', () => {
  it('groups moves by day with counts, kind badges and trade sides', () => {
    renderWithProviders(<MobileActivityFeed activity={ACTIVITY} />, { route: '/activity' })
    expect(screen.getByText('3 moves · 1 add · 0 drops · 1 waiver claim · 1 trade')).toBeInTheDocument()
    const list = screen.getByRole('region', { name: 'Moves' })
    expect(within(list).getByRole('heading', { name: 'Fri, Nov 6, 2026' })).toBeInTheDocument()
    expect(within(list).getByRole('heading', { name: 'Thu, Nov 5, 2026' })).toBeInTheDocument()
    expect(within(list).getByText('Added')).toBeInTheDocument()
    expect(within(list).getByText('Waiver claim')).toBeInTheDocument()
    expect(within(list).getByRole('link', { name: 'View trade' })).toHaveAttribute('href', '/activity?tab=trades&trade=t1')
    expect(within(list).getByRole('group', { name: 'DORELIT received' })).toHaveTextContent('Charles Bassey')
    const added = within(list).getByRole('group', { name: 'Added' })
    const link = within(added).getByRole('link', { name: 'Terrence Shannon Jr.' })
    expect(link).toHaveAttribute('href', '/activity?player=1')
    const portrait = link.querySelector('img')!
    expect(portrait).toHaveAttribute('src', expect.stringContaining('/1.png'))
    expect(portrait).toHaveAttribute('alt', '')
    fireEvent.error(portrait)
    expect(link.querySelector('img')).toBeNull()
    expect(link).toHaveAccessibleName('Terrence Shannon Jr.')
    expect(within(list).getAllByRole('group', { name: 'Released' })[0]).toHaveTextContent('Collin Gillespie')
  })

  it('distinguishes trade-related releases from regular drops', () => {
    const base = { ...ACTIVITY.moves[0], added: [] }
    renderWithProviders(<MobileActivityFeed activity={{
      ...ACTIVITY,
      moves: [{ ...base, kind: 'drop' }, { ...base, id: 'trade-drop', kind: 'trade_drop' }],
    }} />, { route: '/activity' })
    const timeline = screen.getByRole('region', { name: 'Moves' })
    expect(within(timeline).getByText('Drop')).toBeInTheDocument()
    expect(within(timeline).getByText('Trade-related drop')).toBeInTheDocument()
    expect(within(timeline).getAllByRole('group', { name: 'Released' })).toHaveLength(2)
  })

  it('Team and Type are bottom-sheet pickers', async () => {
    renderWithProviders(<MobileActivityFeed activity={ACTIVITY} />, { route: '/activity' })
    await userEvent.click(screen.getByRole('button', { name: 'Type: All moves' }))
    await userEvent.click(screen.getByRole('option', { name: 'Trades' }))
    const list = screen.getByRole('region', { name: 'Moves' })
    expect(within(list).queryByText('Added')).toBeNull()
    expect(within(list).getByRole('group', { name: 'DORELIT received' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Type: Trades' }))
    await userEvent.click(screen.getByRole('option', { name: 'All moves' }))
    await userEvent.click(screen.getByRole('button', { name: 'Team: All teams' }))
    await userEvent.click(screen.getByRole('option', { name: 'DORELIT' }))
    expect(screen.getByText('2 moves · 0 adds · 0 drops · 1 waiver claim · 1 trade')).toBeInTheDocument()
  })

  it('date range narrows the feed and says when nothing matches', async () => {
    renderWithProviders(<MobileActivityFeed activity={ACTIVITY} />, { route: '/activity' })
    const from = screen.getByLabelText('From')
    await userEvent.type(from, '2026-12-01')
    expect(screen.getByText('No moves match these filters.')).toBeInTheDocument()
  })
})
