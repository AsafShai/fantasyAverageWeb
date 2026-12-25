import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/helpers'
import LinesOfTheNight from '../LinesOfTheNight'
import type { SlatePlayerValue } from '../../../types/boxScore'

vi.mock('html-to-image', () => ({ toBlob: vi.fn(async () => new Blob(['png'], { type: 'image/png' })) }))
vi.mock('../../../config/featureFlags', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  FF_SHARE_CARDS: true,
}))

const luka: SlatePlayerValue = {
  on_court: false, usg: '', oreb: '', dreb: '', pf: '', plus_minus: '',
  player_id: '3945274', name: 'Luka Doncic', position: 'G', team_abbr: 'LAL', team_logo: '',
  opponent_abbr: 'UTAH', is_home: false, game_id: '1', game_status: 'final',
  min: '38', pts: '52', reb: '8', ast: '10', stl: '2', blk: '0', tov: '4',
  fg: '17-30', fg3: '8-18', ft: '10-11', z: 2.59, fantasy_team: 'LA', fantasy_team_name: 'Lakers Fans',
  lineup_slot: 'PG', started: true, stats: { OREB: 2, DREB: 6, PF: 3 },
}

function rostered(index: number): SlatePlayerValue {
  return {
    ...luka,
    player_id: String(100 + index),
    name: `Rostered ${index}`,
    z: 3 - index * 0.1,
    fantasy_team: 'LA',
    fantasy_team_name: 'Lakers Fans',
  }
}

describe('LinesOfTheNight', () => {
  it('shares the image only, with no caption to send or copy', async () => {
    const user = userEvent.setup()
    renderWithProviders(<LinesOfTheNight players={[luka]} spoilerGuard={false} dateLabel="Sunday, Oct 25" games={7} />)
    await user.click(screen.getByRole('button', { name: /Lines of the night/ }))
    const row = screen.getByText('Luka Doncic').closest('li')
    const photos = row?.querySelectorAll('img') ?? []
    expect(photos[0]).toHaveAttribute('src', expect.stringContaining('/3945274.png'))
    expect(photos[1]).toHaveAttribute('src', expect.stringContaining('lal'))
    await user.click(screen.getByRole('button', { name: 'Share' }))
    expect(screen.getByRole('dialog', { name: 'Share as image' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download PNG' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send on WhatsApp' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copy message' })).not.toBeInTheDocument()
  })

  it('makes the image with even weights until the reader asks for their own', async () => {
    const user = userEvent.setup()
    // By my weights (no points) the big man leads; with every category the same the scorer does.
    const weights = { PTS: 0, REB: 2 }
    const scorer = { ...luka, player_id: '1', name: 'Pure Scorer', z: 0, categoryZ: { PTS: 6, REB: 0 } }
    const big = { ...luka, player_id: '2', name: 'Big Man', z: 3, categoryZ: { PTS: 0, REB: 3 } }
    renderWithProviders(
      <LinesOfTheNight players={[big, scorer]} spoilerGuard={false} dateLabel="Sunday, Oct 25" games={7}
        zSource={{ pool: [], categories: ['PTS', 'REB'], reverseCategories: [], weights }} />,
    )
    await user.click(screen.getByRole('button', { name: /Lines of the night/ }))
    await user.click(screen.getByRole('button', { name: 'Share' }))
    const image = () => document.querySelector('.share-card-canvas') as HTMLElement
    const order = () => [...image().querySelectorAll('li')].map(row => row.textContent?.match(/Pure Scorer|Big Man/)?.[0])
    expect(order()).toEqual(['Pure Scorer', 'Big Man'])
    expect(image()).toHaveTextContent('+3.00')
    expect(image()).toHaveTextContent('All categories weighted equally')

    await user.click(screen.getByRole('checkbox', { name: /Use my weights/ }))
    expect(order()).toEqual(['Big Man', 'Pure Scorer'])
    expect(image()).toHaveTextContent('Weights: REB 2.0 · PTS punt')
  })

  it('keeps a free agent who is outside the overall top 5', async () => {
    const user = userEvent.setup()
    const freeAgent: SlatePlayerValue = {
      ...luka,
      player_id: '9',
      name: 'Waiver Wire',
      z: 0.4,
      fantasy_team: null,
      fantasy_team_name: null,
    }
    renderWithProviders(
      <LinesOfTheNight
        players={[...Array.from({ length: 6 }, (_, index) => rostered(index)), freeAgent]}
        spoilerGuard={false}
        dateLabel="Sunday, Oct 25"
        games={7}
      />,
    )
    await user.click(screen.getByRole('button', { name: /Lines of the night/ }))
    expect(screen.queryByText('Waiver Wire')).not.toBeInTheDocument()
    expect(screen.queryByText('Rostered 5')).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'FA of the night' }))
    expect(screen.getByText('Waiver Wire')).toBeInTheDocument()
    expect(screen.getByText('FA')).toBeInTheDocument()
    expect(screen.queryByText('Rostered 0')).not.toBeInTheDocument()
  })

  it('shows only minutes and the eight standard categories even when more stats are available', async () => {
    const user = userEvent.setup()
    const fullLine = { ...luka, usg: '32.0%', oreb: '2', dreb: '6', pf: '3', plus_minus: '+8' }
    renderWithProviders(<LinesOfTheNight players={[fullLine]} spoilerGuard={false} dateLabel="Sunday, Oct 25" games={7} />)
    await user.click(screen.getByRole('button', { name: /Lines of the night/ }))
    const row = within(screen.getByRole('group', { name: 'Luka Doncic line' }))
    expect(row.getAllByRole('term').map(term => term.textContent)).toEqual(['MIN', 'FG', 'FT', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'])
    expect(row.getByText('FG').nextElementSibling).toHaveTextContent('56.7%')
    expect(screen.queryByRole('button', { name: /^(All stats|8 categories)$/ })).not.toBeInTheDocument()
  })
})
