import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { zScoreHeatColor } from '../../../utils/colorUtils'
import type { PlayerDossier } from '../playerDossierPayload'
import { PlayerDossierLoadingCard, PlayerDossierShareCard } from '../PlayerDossierShareCard'

const dossier: PlayerDossier = {
  playerId: '3',
  name: 'Shai Gilgeous-Alexander',
  nameLead: 'Shai',
  nameTail: 'Gilgeous-Alexander',
  teamLine: 'Oklahoma City Thunder (OKC) · PG · #2',
  jersey: '2',
  photoUrl: null,
  rosterLabel: 'Rostered by Brick City',
  heroRank: '#4',
  heroRankSub: 'of 412 · #2 PG',
  heroPool: 'of 412',
  positionRanks: ['#2 PG'],
  heroZ: '+1.84',
  heroZValue: 1.84,
  heroGp: '40',
  heroMpg: '34.6 MPG',
  periods: [
    { key: 'season', label: 'Season', rank: 4, poolSize: 412, totalZ: 1.84, gp: 40, best: false },
    { key: 'last_7', label: 'Last 7', rank: 2, poolSize: 400, totalZ: 2.41, gp: 3, best: true },
    { key: 'last_15', label: 'Last 15', rank: 3, poolSize: 400, totalZ: 2.12, gp: 7, best: false },
    { key: 'last_30', label: 'Last 30', rank: 6, poolSize: 410, totalZ: 1.55, gp: 14, best: false },
  ],
  windowCats: ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'],
  windows: [{
    cat: 'PTS',
    cells: [
      { value: '32.1', z: 0.1 },
      { value: '36.4', z: 2.4 },
      { value: '34.2', z: 0 },
      { value: '31.0', z: -2.2 },
    ],
  }],
  games: [
    { date: '2026-11-01', z: 1.4, label: 'Nov 1', matchup: 'vs DEN' },
    { date: '2026-11-03', z: -0.8, label: 'Nov 3', matchup: '@LAL' },
  ],
  gamesRange: 'Nov 1 – Nov 3',
  asOf: 'Nov 3',
}

describe('PlayerDossierShareCard', () => {
  it('shows period rank in the windows header and averages without a per-stat rank', () => {
    render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const windows = screen.getByTestId('player-windows')
    expect(within(windows).getByText('#2')).toBeInTheDocument()
    expect(within(windows).getByText('36.4').closest('span')).toHaveStyle({ color: zScoreHeatColor(2.4) })
    expect(within(windows).getByText('31.0').closest('span')).toHaveStyle({ color: zScoreHeatColor(-2.2) })
    expect(within(windows).queryByText('TO')).not.toBeInTheDocument()
    expect(screen.getByTestId('player-form')).toBeInTheDocument()
    expect(screen.getByText('+1.4')).toBeInTheDocument()
    expect(screen.getByText('−0.8')).toBeInTheDocument()
    expect(screen.queryByText('Fantasy tenure')).not.toBeInTheDocument()
    expect(screen.queryByText(/proj/)).not.toBeInTheDocument()
    const chart = screen.getByTestId('player-form')
    expect(chart.querySelector('line[stroke-dasharray]')).not.toBeNull()
    const seasonLabel = within(chart).getByText('season +1.8')
    const firstGame = within(chart).getByText('+1.4')
    expect(seasonLabel.getAttribute('text-anchor')).toBe('end')
    expect(Number(seasonLabel.getAttribute('x'))).toBeLessThan(Number(firstGame.getAttribute('x')))
    expect(within(chart).queryByText('z = 0')).not.toBeInTheDocument()
  })

  it('shows games played for every window, in a neutral color', () => {
    render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const windows = screen.getByTestId('player-windows')
    for (const gp of ['40 GP', '3 GP', '7 GP', '14 GP']) {
      const cell = within(windows).getByText(gp)
      expect(cell).toBeInTheDocument()
      expect(cell.getAttribute('style')).toBeNull()
    }
  })

  it('writes a dash for a window with no line', () => {
    const periods = dossier.periods.map((period) => (period.key === 'last_7' ? { ...period, gp: null } : period))
    render(<PlayerDossierShareCard dark={false} dossier={{ ...dossier, periods }} />)
    expect(within(screen.getByTestId('player-windows')).getByText('— GP')).toBeInTheDocument()
  })

  it('puts the day and the opponent under every game, and the range in the heading', () => {
    render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const chart = screen.getByTestId('player-form')
    expect(within(chart).getByText('NOV 1')).toBeInTheDocument()
    expect(within(chart).getByText('vs DEN')).toBeInTheDocument()
    expect(within(chart).getByText('NOV 3')).toBeInTheDocument()
    expect(within(chart).getByText('@LAL')).toBeInTheDocument()
    expect(chart.querySelectorAll('rect')).toHaveLength(2)
    expect(screen.getByText('Last 2 games')).toBeInTheDocument()
    expect(screen.getByText(/Nov 1 – Nov 3/)).toBeInTheDocument()
  })

  it('writes each stat\'s z beside its average, in the same color', () => {
    render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const windows = screen.getByTestId('player-windows')
    const cell = within(windows).getByText('36.4').closest('span') as HTMLElement
    expect(within(cell).getByText('+2.40')).toBeInTheDocument()
    expect(within(within(windows).getByText('31.0').closest('span') as HTMLElement).getByText('−2.20')).toBeInTheDocument()
    expect(screen.queryByText('Season categories')).not.toBeInTheDocument()
  })

  it('colors the season z by its sign and lists the position ranks', () => {
    const { container, rerender } = render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    expect(container.querySelector('.pds-hero-z strong')).toHaveClass('pds-up')
    expect(screen.getByText('#2 PG')).toBeInTheDocument()
    expect(screen.getByText('Through Nov 3')).toBeInTheDocument()
    rerender(<PlayerDossierShareCard dark={false} dossier={{ ...dossier, heroZ: '−0.42', heroZValue: -0.42 }} />)
    expect(container.querySelector('.pds-hero-z strong')).toHaveClass('pds-down')
  })

  it('puts his number in the photo\'s place when ESPN has none', () => {
    const { container, rerender } = render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const photo = container.querySelector('.pds-shot img') as HTMLImageElement
    expect(photo.src).toContain('/players/full/3.png')
    fireEvent.error(photo)
    expect(container.querySelector('.pds-shot img')).toBeNull()
    expect(container.querySelector('.pds-shot-mark')?.textContent).toBe('2')
    // The next player gets his own try at a photo.
    rerender(<PlayerDossierShareCard dark={false} dossier={{ ...dossier, playerId: '9', jersey: '' }} />)
    expect(container.querySelector('.pds-shot-mark')).toBeNull()
    const next = container.querySelector('.pds-shot img') as HTMLImageElement
    expect(next.src).toContain('/players/full/9.png')
    fireEvent.error(next)
    expect(container.querySelector('.pds-shot-mark')?.textContent).toBe('SG')
  })

  it('renders a loading poster', () => {
    render(<PlayerDossierLoadingCard dark={false} />)
    expect(screen.getByText('Loading player report')).toBeInTheDocument()
  })
})