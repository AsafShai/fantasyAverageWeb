import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/helpers'
import { SAMPLE_BREAKDOWN } from '../../../mockups/shotQuality/sampleBreakdown'
import { ShootingTabContent } from '../ShootingTab'
import { headline } from '../format'

// The player page's Shooting tab, fed the mockups' sample response (built by the
// real backend builders): Nickeil Alexander-Walker as of Dec 4, 2026.

const renderTab = (data = SAMPLE_BREAKDOWN, baselineSeasons = 2, onBaselineChange = vi.fn()) =>
  renderWithProviders(<ShootingTabContent data={data} baselineSeasons={baselineSeasons} onBaselineChange={onBaselineChange} />)

describe('Shooting tab', () => {
  it('says in plain words what moved: same shots, fewer go in', () => {
    expect(headline(SAMPLE_BREAKDOWN.shots)).toBe('Same shots, fewer go in.')
    renderTab()
    expect(screen.getByText('Same shots, fewer go in.')).toBeInTheDocument()
  })

  it('reads each stat against the chosen Baseline, and the switch reports the other choice', async () => {
    const onChange = vi.fn()
    renderTab(SAMPLE_BREAKDOWN, 2, onChange)
    // FG% σ −1.94 and 3P% σ −1.78 against the prior 2 seasons; FT% +0.74
    expect(screen.getAllByText('Unusually cold')).toHaveLength(2)
    expect(screen.getAllByText('Normal ups and downs')).toHaveLength(1)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Last season only' }))
    expect(onChange).toHaveBeenCalledWith(1)
  })

  it('shows the league’s FG% in each area next to his', () => {
    renderTab()
    const where = screen.getByRole('region', { name: 'Where he shoots' })
    expect(within(where).getByText('League')).toBeInTheDocument()
    expect(within(where).getByRole('button', { name: /^Rim:.*league 67\.0/ })).toBeInTheDocument()
  })

  it('opens the shot types inside an area', async () => {
    renderTab()
    const rim = screen.getByRole('button', { name: /^Rim:/ })
    expect(rim).toHaveAttribute('aria-expanded', 'false')
    await userEvent.setup().click(rim)
    expect(rim).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Layup')).toBeInTheDocument()
  })

  it('splits the FG% change into which shots he took and how many went in', () => {
    renderTab()
    expect(screen.getByText(/Why his FG% dropped: 45\.9% → 39\.7%/)).toBeInTheDocument()
    expect(screen.getByText('Which shots he took')).toBeInTheDocument()
    expect(screen.getByText('How many went in')).toBeInTheDocument()
    expect(screen.queryByText(/diet/i)).toBeNull()
  })

  it('without stored shots: box-score part only, and says so', () => {
    renderTab({ ...SAMPLE_BREAKDOWN, shots: null })
    expect(screen.getAllByText(/Unusually cold|Normal ups and downs/).length).toBe(3)
    expect(screen.getByText(/aren’t available for him yet/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Where he shoots' })).toBeNull()
  })
})
