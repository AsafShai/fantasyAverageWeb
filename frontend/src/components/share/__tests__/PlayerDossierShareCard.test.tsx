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
  tiles: [
    { cat: 'PTS', value: '32.1', z: 2.4, rank: 3 },
    { cat: 'AST', value: '6.4', z: 0.2, rank: 120 },
    { cat: 'REB', value: '4.1', z: -0.3, rank: 190 },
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
  trends: [
    { cat: 'PTS', kind: 'league', values: [2.8, 3.4], recent: '34.0', level: 3.1, seasonLevel: 3.02, delta: 0.08 },
    { cat: 'REB', kind: 'league', values: [0.4, -0.9], recent: '4.0', level: -0.6, seasonLevel: -0.38, delta: -0.22 },
    { cat: 'MIN', kind: 'own', values: [34, 36], recent: '35.0', level: 35, seasonLevel: 34.6, delta: 0.4 },
    { cat: 'USG', kind: 'own', values: [31, 31], recent: '31.0', level: 31, seasonLevel: null, delta: null },
  ],
  gamesRange: 'Nov 1 – Nov 3',
  asOf: 'Nov 3',
}

describe('PlayerDossierShareCard', () => {
  it('shows period rank in the windows header and averages without a per-stat rank', () => {
    render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const windows = screen.getByTestId('player-windows')
    expect(within(windows).getByText('#2')).toBeInTheDocument()
    expect(within(windows).getByText('36.4')).toHaveStyle({ color: zScoreHeatColor(2.4) })
    expect(within(windows).getByText('31.0')).toHaveStyle({ color: zScoreHeatColor(-2.2) })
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

  it('marks every season category with its z tone and paints none solid', () => {
    const { container } = render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const tiles = [...container.querySelectorAll('.pds-tile')]
    expect(tiles.map((tile) => tile.className)).toEqual(['pds-tile pds-up', 'pds-tile pds-up', 'pds-tile pds-down'])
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

  it('charts every category against the league on one scale, minutes and usage on their own', () => {
    render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const tiles = [...screen.getByTestId('player-trends').children] as HTMLElement[]
    expect(tiles.map((tile) => tile.querySelector('header b')?.textContent)).toEqual(['PTS', 'REB', 'MIN', 'USG'])
    const [pts, reb, min, usg] = tiles
    expect(within(pts).getByText('34.0')).toBeInTheDocument()
    expect(within(pts).getByText('Z +3.10')).toHaveClass('pds-up')
    expect(within(pts).getByText('+0.08 vs season')).toHaveClass('pds-up')
    expect(within(reb).getByText('Z −0.60')).toHaveClass('pds-down')
    expect(within(reb).getByText('−0.22 vs season')).toHaveClass('pds-down')
    // One scale: the league-average line sits at the same height in every category tile.
    const zero = (tile: HTMLElement) => tile.querySelector('line:not([stroke-dasharray])')?.getAttribute('y1')
    expect(zero(pts)).toBe(zero(reb))
    expect(zero(pts)).not.toBeNull()
    expect(pts.querySelector('line[stroke-dasharray]')).not.toBeNull()
    // The last game's dot: green above the league's average, red below it.
    expect(pts.querySelector('circle')?.getAttribute('fill')).toBe('#4ade80')
    expect(reb.querySelector('circle')?.getAttribute('fill')).toBe('#ef4444')
    // Minutes and usage: his own range, no league line, no red or green.
    expect(min.querySelector('line:not([stroke-dasharray])')).toBeNull()
    expect(within(min).getByText('Season 34.6')).toBeInTheDocument()
    expect(within(min).getByText('+0.4 vs season')).toBeInTheDocument()
    expect(within(usg).getByText('His own range')).toBeInTheDocument()
    expect(usg.querySelector('polyline')?.getAttribute('points')).not.toContain('NaN')   // a flat run still draws
    expect(usg.querySelector('line')).toBeNull()
  })

  it('leaves the strip out when there is nothing to chart', () => {
    render(<PlayerDossierShareCard dark={false} dossier={{ ...dossier, trends: [] }} />)
    expect(screen.queryByTestId('player-trends')).not.toBeInTheDocument()
  })

  it('renders a loading poster', () => {
    render(<PlayerDossierLoadingCard dark={false} />)
    expect(screen.getByText('Loading player report')).toBeInTheDocument()
  })
})