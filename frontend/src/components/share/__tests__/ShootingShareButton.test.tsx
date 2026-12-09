import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toBlob } from 'html-to-image'
import { renderWithProviders } from '../../../test/helpers'
import { SAMPLE_BREAKDOWN } from '../../../mockups/shotQuality/sampleBreakdown'
import { ShootingTabContent } from '../../shooting/ShootingTab'
import { ShootingTabMobileContent } from '../../../mobile/profile/ShootingTabMobile'
import type { NbaPlayerBio } from '../../../types/api'

vi.mock('html-to-image', () => ({ toBlob: vi.fn() }))
vi.mock('../../../config/featureFlags', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../config/featureFlags')>()),
  FF_SHARE_CARDS: true,
}))

const BIO: NbaPlayerBio = {
  id: '1', display_name: 'Nickeil Alexander-Walker', team: 'Atlanta Hawks', team_abbr: 'ATL', conference: 'East',
  division: 'Southeast', position: 'Guard', photo_url: null, height: null, nationality: null, age: null, jersey_number: '7',
}

const renderTab = (data = SAMPLE_BREAKDOWN, baselineSeasons = 2) =>
  renderWithProviders(<ShootingTabContent data={data} baselineSeasons={baselineSeasons} onBaselineChange={vi.fn()} />)

describe('Share shooting', () => {
  beforeEach(() => {
    vi.mocked(toBlob).mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.includes('/nba-players/1')) return Response.json(BIO)
      return new Response('not found', { status: 404 })
    }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('sits next to "Compare on Trends" and shares the tab as a poster with a message', async () => {
    const { baseElement } = renderTab()
    await userEvent.click(screen.getByRole('button', { name: 'Share shooting' }))

    const card = () => baseElement.querySelector('.share-card') as HTMLElement
    await waitFor(() => expect(card().querySelector('.ssc-tile')).not.toBeNull())
    expect(within(card()).getByText('Atlanta Hawks (ATL) · Guard · #7')).toBeInTheDocument()
    expect(within(card()).getByText('This season · 21 games')).toBeInTheDocument()
    expect(within(card()).getByText('Same shots, fewer go in.')).toBeInTheDocument()
    // a message rides along, so WhatsApp is offered
    expect(await screen.findByRole('button', { name: 'Send on WhatsApp' })).toBeInTheDocument()
  })

  it('follows the Baseline choice on the tab', async () => {
    const { baseElement } = renderTab(SAMPLE_BREAKDOWN, 1)
    await userEvent.click(screen.getByRole('button', { name: 'Share shooting' }))
    const card = () => baseElement.querySelector('.share-card') as HTMLElement
    await waitFor(() => expect(card().querySelector('.ssc-tile')).not.toBeNull())
    expect(card()).toHaveTextContent('Baseline 45.2%')
    expect(card()).toHaveTextContent('Baseline: last season')
  })

  it('makes the image again for a new time frame, and holds it while that frame loads', async () => {
    const lastFifteen = { ...SAMPLE_BREAKDOWN, games: 7, time_period: 'last_15' as const, period_start: '2026-11-20', period_end: '2026-12-04' }
    const tab = (data: typeof SAMPLE_BREAKDOWN, refreshing: boolean) =>
      <ShootingTabContent data={data} baselineSeasons={2} onBaselineChange={vi.fn()} refreshing={refreshing} />
    const { baseElement, rerender } = renderWithProviders(tab(SAMPLE_BREAKDOWN, false))
    await userEvent.click(screen.getByRole('button', { name: 'Share shooting' }))
    const card = () => baseElement.querySelector('.share-card') as HTMLElement
    await waitFor(() => expect(card()).toHaveTextContent('This season · 21 games'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled())

    // The time frame changed: until its data lands, the old image can't go out.
    rerender(tab(SAMPLE_BREAKDOWN, true))
    expect(screen.getByRole('button', { name: 'Download PNG' })).toBeDisabled()
    expect(screen.getByText('Loading the data…')).toBeInTheDocument()

    rerender(tab(lastFifteen, false))
    await waitFor(() => expect(card()).toHaveTextContent('Last 15 Days · Nov 20 – Dec 4 · 7 games'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled())
  })

  it('is not offered when there are no games in the time frame', () => {
    renderTab({ ...SAMPLE_BREAKDOWN, games: 0 })
    expect(screen.queryByRole('button', { name: 'Share shooting' })).toBeNull()
  })
})

describe('Share shooting on a phone', () => {
  it('sits in the first card of the phone tab', () => {
    renderWithProviders(<ShootingTabMobileContent data={SAMPLE_BREAKDOWN} baselineSeasons={2} onBaselineChange={vi.fn()} />)
    const first = screen.getByRole('region', { name: 'This season vs his Baseline' })
    expect(within(first).getByRole('button', { name: 'Share shooting' })).toBeInTheDocument()
  })
})
