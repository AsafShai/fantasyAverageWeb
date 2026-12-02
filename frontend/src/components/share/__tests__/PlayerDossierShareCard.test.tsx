import { render, screen, within } from '@testing-library/react'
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
  photoUrl: null,
  rosterLabel: 'Rostered by Brick City',
  heroRank: '#4',
  heroRankSub: 'of 412 · #2 PG',
  heroZ: '+1.84',
  heroGp: '40',
  heroMpg: '34.6 MPG',
  periods: [
    { key: 'season', label: 'Season', rank: 4, poolSize: 412, totalZ: 1.84, best: false },
    { key: 'last_7', label: 'Last 7', rank: 2, poolSize: 400, totalZ: 2.41, best: true },
    { key: 'last_15', label: 'Last 15', rank: 3, poolSize: 400, totalZ: 2.12, best: false },
    { key: 'last_30', label: 'Last 30', rank: 6, poolSize: 410, totalZ: 1.55, best: false },
  ],
  tiles: [{ cat: 'PTS', value: '32.1', z: 2.4, rank: 3 }, { cat: 'TO', value: '2.4', z: -0.3, rank: 90 }],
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
  games: [{ date: '2026-11-01', z: 1.4 }, { date: '2026-11-03', z: -0.8 }],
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

  it('renders a loading poster', () => {
    render(<PlayerDossierLoadingCard dark={false} />)
    expect(screen.getByText('Loading player report')).toBeInTheDocument()
  })
})