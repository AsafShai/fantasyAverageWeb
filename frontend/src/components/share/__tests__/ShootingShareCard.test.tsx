import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SAMPLE_BREAKDOWN } from '../../../mockups/shotQuality/sampleBreakdown'
import { ShootingShareCard, ShootingShareLoadingCard } from '../ShootingShareCard'
import { buildShootingShare } from '../shootingSharePayload'

const share = (data = SAMPLE_BREAKDOWN) => buildShootingShare('4278039', data, 2, null)

describe('ShootingShareCard', () => {
  it('heads the poster with the name, the time frame and the date', () => {
    render(<ShootingShareCard share={share()} />)
    expect(screen.getByText('Fantasy League · Shooting Report')).toBeInTheDocument()
    expect(screen.getByText('Nickeil')).toBeInTheDocument()
    expect(screen.getByText('Alexander-Walker')).toBeInTheDocument()
    expect(screen.getByText('This season · 21 games')).toBeInTheDocument()
    expect(screen.getByText('Through Dec 4')).toBeInTheDocument()
  })

  it('leads with the plain-words line, makes vs the league and shot difficulty', () => {
    const { container } = render(<ShootingShareCard share={share()} />)
    const hero = container.querySelector('.ssc-hero') as HTMLElement
    expect(within(hero).getByText('Same shots, fewer go in.')).toBeInTheDocument()
    expect(within(hero).getByText('6.0')).toHaveClass('ssc-down')
    expect(within(hero).getByText('Below')).toBeInTheDocument()
    // a lower-case σ: the units row is upper case, the chip opts out
    expect(within(hero).getByText('−1.8σ')).toHaveClass('ssc-sigma')
    expect(within(hero).getByText('SAME')).toBeInTheDocument()
    expect(hero).toHaveTextContent('League eFG% on shots like his: 55.1 → 55.5')
  })

  it('reads each stat against his Baseline with the verdict', () => {
    const { container } = render(<ShootingShareCard share={share()} />)
    const tiles = [...container.querySelectorAll('.ssc-tile')] as HTMLElement[]
    expect(tiles.map(t => t.querySelector('small')?.textContent)).toEqual(['FG%', '3P%', 'FT%'])
    expect(tiles[0]).toHaveTextContent('39.7%')
    expect(tiles[0]).toHaveTextContent('Baseline 44.8%')
    expect(tiles[0]).toHaveTextContent('Unusually cold')
    expect(tiles[0]).toHaveTextContent('141/355 · −1.9σ')
    expect(tiles[2]).toHaveTextContent('Normal ups and downs')
  })

  it('draws the court and lists each area against last season and the league', () => {
    const { container } = render(<ShootingShareCard share={share()} />)
    expect(container.querySelector('svg.ssc-court')).not.toBeNull()
    const rows = [...container.querySelectorAll('.ssc-areas .ssc-row:not(.ssc-head)')] as HTMLElement[]
    expect(rows).toHaveLength(5)
    // Rim: 61.1 → 57.7, league 67.0
    expect(rows[0]).toHaveTextContent('Rim')
    expect(rows[0]).toHaveTextContent('61.1')
    expect(rows[0]).toHaveTextContent('57.7')
    expect(within(rows[0]).getByText('9.3 below')).toHaveClass('ssc-down')
    expect(within(rows[2]).getByText('7.5 above')).toHaveClass('ssc-up')
  })

  it('says why his FG% dropped and how his threes moved', () => {
    render(<ShootingShareCard share={share()} />)
    expect(screen.getByText('Why his FG% dropped')).toBeInTheDocument()
    expect(screen.getByText('2025-26 45.9% → 2026-27 39.7% (−6.2)')).toBeInTheDocument()
    expect(screen.getByText('Almost all of it is misses: he took the same kinds of shots, and fewer went in.')).toBeInTheDocument()
    expect(screen.getByText('Threes by type')).toBeInTheDocument()
    expect(screen.getByText('3.2 below')).toBeInTheDocument()
    expect(screen.getByText('1.4 above')).toBeInTheDocument()
  })

  it('keeps to the Baseline part when there are no ESPN shots for him', () => {
    const { container } = render(<ShootingShareCard share={share({ ...SAMPLE_BREAKDOWN, shots: null })} />)
    expect(container.querySelector('.ssc-hero')).toBeNull()
    expect(container.querySelectorAll('.ssc-tile')).toHaveLength(3)
    expect(screen.queryByText('Where he shoots')).toBeNull()
    expect(screen.queryByText(/Why his FG%/)).toBeNull()
  })

  it('has a loading card', () => {
    render(<ShootingShareLoadingCard />)
    expect(screen.getByText('Loading shooting report')).toBeInTheDocument()
  })
})
