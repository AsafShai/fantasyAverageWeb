import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/helpers'
import { SAMPLE_BREAKDOWN } from '../../../mockups/shotQuality/sampleBreakdown'
import { ShootingTabContent } from '../ShootingTab'
import { headline } from '../format'
import { periodOf, qualityNote } from '../period'
import type { ShootingBreakdownResponse } from '../../../types/api'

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

  it('splits the FG% change into shot choice and shot making, and says which in words', () => {
    renderTab()
    expect(screen.getByText(/Why his FG% dropped: 45\.9% → 39\.7%/)).toBeInTheDocument()
    expect(screen.getByText('Shot choice')).toBeInTheDocument()
    expect(screen.getByText('Shot making')).toBeInTheDocument()
    // −0.3 from shot choice, −5.9 from shot making
    expect(screen.getByText('Almost all of it is misses: he took the same kinds of shots, and fewer went in.')).toBeInTheDocument()
    expect(screen.getByLabelText('Shot making: −5.9 FG% points')).toBeInTheDocument()
    expect(screen.queryByText(/diet/i)).toBeNull()
  })

  it('shows threes by type as numbers against the league, and names the one that moved', () => {
    renderTab()
    expect(screen.getByText('The drop is in his catch-and-shoot threes: 42.4% → 32.9%, 3.2 below the league.')).toBeInTheDocument()
    const row = screen.getByLabelText(/^Catch-and-shoot: 42\.4% last season, 32\.9% this season, league 36\.1%/)
    expect(within(row).getByText('3.2 below')).toBeInTheDocument()
    expect(within(screen.getByLabelText(/^Off the dribble:/)).getByText('1.4 above')).toBeInTheDocument()
  })

  it('without stored shots: box-score part only, and says so', () => {
    renderTab({ ...SAMPLE_BREAKDOWN, shots: null })
    expect(screen.getAllByText(/Unusually cold|Normal ups and downs/).length).toBe(3)
    expect(screen.getByText(/aren’t available for him yet/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Where he shoots' })).toBeNull()
  })
})

// The player page's time frame: the same response shape for a stretch of the
// season, still compared to last season.
const window15 = (over: Partial<ShootingBreakdownResponse> = {}): ShootingBreakdownResponse => ({
  ...SAMPLE_BREAKDOWN,
  time_period: 'last_15',
  period_start: '2026-11-20',
  period_end: '2026-12-04',
  games: 7,
  ...over,
})

describe('Shooting tab time frames', () => {
  it('names each time frame in plain words', () => {
    const base = { season: '2026-27', period_start: '2026-11-20', period_end: '2026-12-04' }
    expect(periodOf({ ...base, time_period: 'season' })).toMatchObject({ season: true, key: '2026-27', when: 'this season' })
    expect(periodOf({ ...base, time_period: 'last_15' })).toMatchObject({
      season: false, title: 'Last 15 Days', when: 'in the last 15 days', legend: 'last 15 days', range: 'Nov 20 – Dec 4',
    })
    expect(periodOf({ ...base, time_period: 'last_night', period_start: '2026-12-04' })).toMatchObject({
      title: 'Last night', when: 'last night', range: 'Dec 4',
    })
    expect(periodOf({ ...base, time_period: 'custom' })).toMatchObject({
      title: 'Nov 20 – Dec 4', when: 'from Nov 20 to Dec 4', legend: 'Nov 20 – Dec 4',
    })
  })

  it('shows the stretch and its dates, against last season', () => {
    renderTab(window15())
    expect(screen.getByRole('heading', { name: /Last 15 Days vs his Baseline · Nov 20 – Dec 4, 7 games/ })).toBeInTheDocument()
    expect(screen.getByText('Shot chart, Last 15 Days')).toBeInTheDocument()
    expect(screen.getByText('By area: last season vs last 15 days')).toBeInTheDocument()
    expect(screen.getByText(/Last 15 Days \(Nov 20 – Dec 4\), no forecast\..*Last season is the comparison/)).toBeInTheDocument()
  })

  it('says why shot difficulty is missing when the stretch has too few shots', () => {
    const shots = SAMPLE_BREAKDOWN.shots!
    const few = window15({
      shots: { ...shots, quality: [shots.quality[0], { ...shots.quality[1], attempts: 31, efg: 48.4, xefg: null, shot_making: null, shot_making_sigma: null }] },
    })
    expect(qualityNote(few, periodOf(few))).toBe('Shot difficulty and makes vs the league need 50 shots; he has 31 in the last 15 days.')
    renderTab(few)
    expect(screen.getByText(/he has 31 in the last 15 days/)).toBeInTheDocument()
    expect(screen.queryByText('Shot difficulty')).toBeNull()
    expect(qualityNote(SAMPLE_BREAKDOWN, periodOf(SAMPLE_BREAKDOWN))).toBeNull()
  })

  it('a stretch without games says so and keeps the time frame in charge', () => {
    renderTab(window15({ time_period: 'last_7', period_start: '2026-11-28', games: 0 }))
    expect(screen.getByText('No games in the last 7 days. Pick another time frame above.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Where he shoots' })).toBeNull()
  })
})
