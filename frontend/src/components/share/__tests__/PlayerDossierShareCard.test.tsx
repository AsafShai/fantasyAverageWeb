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
    { key: 'season', label: 'Season', rank: 4, poolSize: 412, totalZ: 1.84, gp: 40 },
    { key: 'last_7', label: 'Last 7', rank: 2, poolSize: 400, totalZ: 2.41, gp: 3 },
    { key: 'last_15', label: 'Last 15', rank: 3, poolSize: 400, totalZ: 2.12, gp: 7 },
    { key: 'last_30', label: 'Last 30', rank: 6, poolSize: 410, totalZ: 1.55, gp: 14 },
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
    { date: '2026-11-01', z: 1.4, label: 'Nov 1', matchup: 'vs DEN', owner: 'LA', lineup: 'started' },
    { date: '2026-11-03', z: -0.8, label: 'Nov 3', matchup: '@LAL', owner: 'MT', lineup: 'bench' },
  ],
  trends: [
    { cat: 'PTS', values: [20, 24, 26, 28, 30, 34, 38], recent: '34.0', level: 34, league: 13.6, delta: 20.4, percent: false, z: 3.02 },
    { cat: 'REB', values: [6, 6, 5, 5, 5, 4, 3], recent: '4.0', level: 4, league: 4.4, delta: -0.4, percent: false, z: -0.38 },
    { cat: 'FG%', values: [40, 44, 46, 48, 50, 51, 51.9], recent: '51.9%', level: 51.9, league: 46.8, delta: 5.1, percent: true, z: 1.21 },
    { cat: 'USG', values: [31, 31, 31, 31, 31, 31, 31], recent: '31.0', level: 31, league: null, delta: null, percent: false, z: null },
  ],
  owners: ['LA', 'LA', 'LA', 'LA', 'LA', 'MT', 'MT'],
  ownerTeams: [{ abbr: 'LA', name: 'DORELIT' }, { abbr: 'MT', name: 'Machlins team' }],
  seasonGames: 19,
  seasonRange: 'Oct 22 – Nov 3',
  gamesRange: 'Nov 1 – Nov 3',
  asOf: 'Nov 3',
}

describe('PlayerDossierShareCard', () => {
  it('shows every window: rank, z and games played up top, each stat average colored by its z', () => {
    render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const windows = screen.getByTestId('player-windows')
    expect(within(windows).getByText('#2')).toBeInTheDocument()
    expect(within(windows).getByText('Z +2.41')).toBeInTheDocument()
    expect(windows.querySelectorAll('.pds-win-head > div')).toHaveLength(4)
    // No window is painted: the ranks read as plain numbers.
    expect([...windows.querySelectorAll('.pds-win-head > div')].every((cell) => cell.className === '')).toBe(true)
    expect(within(windows).getByText('PTS')).toBeInTheDocument()
    expect(within(windows).getByText('36.4')).toHaveStyle({ color: zScoreHeatColor(2.4) })
    expect(within(windows).getByText('31.0')).toHaveStyle({ color: zScoreHeatColor(-2.2) })
    expect(within(windows).queryByText('TO')).not.toBeInTheDocument()
    expect(screen.queryByText('Fantasy tenure')).not.toBeInTheDocument()
    expect(screen.queryByText(/proj/)).not.toBeInTheDocument()
  })

  it('charts the last games on a z axis, the season as a dashed line labelled at its end', () => {
    render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const chart = screen.getByTestId('player-form')
    expect(within(chart).getByText('+1.4')).toBeInTheDocument()
    expect(within(chart).getByText('−0.8')).toBeInTheDocument()
    expect(chart.querySelector('line[stroke-dasharray]')).not.toBeNull()
    const seasonLabel = within(chart).getByText('season +1.8')
    const lastGame = within(chart).getByText('−0.8')
    expect(seasonLabel.getAttribute('text-anchor')).toBe('start')
    expect(Number(seasonLabel.getAttribute('x'))).toBeGreaterThan(Number(lastGame.getAttribute('x')))
    // The y axis: a tick a whole z, from −2 to +3 at least, zero among them.
    const ticks = [...chart.querySelectorAll('.pds-axis text')].map((node) => node.textContent)
    expect(ticks).toEqual(['−2', '−1', '0', '+1', '+2', '+3'])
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
    expect(chart.querySelectorAll('rect:not(.pds-owners rect)')).toHaveLength(2)
    expect(screen.getByText('Last 2 games')).toBeInTheDocument()
    expect(screen.getByText(/Nov 1 – Nov 3/)).toBeInTheDocument()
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

  it('charts every stat in its own units, against the league average for it', () => {
    render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const tiles = [...screen.getByTestId('player-trends').children] as HTMLElement[]
    expect(tiles.map((tile) => tile.querySelector('header b')?.textContent)).toEqual(['PTS', 'REB', 'FG%', 'USG'])
    const [pts, reb, fg, usg] = tiles
    const axis = (tile: HTMLElement) => [...tile.querySelectorAll('.pds-axis text')].map((node) => node.textContent)
    const y = (node: Element | null, attr = 'y1') => Number(node?.getAttribute(attr))
    // The big number and the y axis speak the same units: 34 points sits between 13 and 38.
    // The big number takes the heat of his season z, as a cell of the windows table does.
    expect(within(pts).getByText('34.0')).toHaveStyle({ color: zScoreHeatColor(3.02) })
    expect(within(reb).getByText('4.0')).toHaveStyle({ color: zScoreHeatColor(-0.38) })
    expect(within(usg).getByText('31.0').getAttribute('style')).toBeNull()   // minutes and usage have none
    expect(screen.queryByText('Season categories')).not.toBeInTheDocument()
    expect(axis(pts)).toEqual(['38'])                      // the low end (13) gives way to the league's label beside it
    expect(axis(reb)).toEqual(['6', '3'])
    // The baseline is the league's average, labelled on the axis and under the chart.
    expect(pts.querySelector('.pds-league-mark')?.textContent).toBe('13.6')
    expect(within(pts).getByText('League 13.6')).toBeInTheDocument()
    expect(within(pts).getByText('+20.4')).toHaveClass('pds-up')
    // Both his games are above it: the line runs over the baseline, the last dot is green.
    const legs = (tile: HTMLElement) => [...tile.querySelectorAll('.pds-run polyline:not(.pds-warm)')]
    const line = legs(pts).flatMap((leg) => (leg.getAttribute('points') ?? '').split(' ').map((point) => Number(point.split(',')[1])))
    expect(line).toHaveLength(3)                               // games five to seven: the full five-game runs
    expect(Math.max(...line)).toBeLessThan(y(pts.querySelector('.pds-league')))
    expect(pts.querySelector('circle')?.getAttribute('fill')).toBe('#4ade80')
    // Below the league: red difference, red dot, and the baseline above his last game.
    expect(within(reb).getByText('−0.4')).toHaveClass('pds-down')
    expect(reb.querySelector('circle')?.getAttribute('fill')).toBe('#ef4444')
    expect(y(reb.querySelector('.pds-league'))).toBeLessThan(y(reb.querySelector('circle'), 'cy'))
    // A percentage reads with its sign, on an axis of percentages around the league's rate.
    expect(within(fg).getByText('51.9%')).toHaveStyle({ color: zScoreHeatColor(1.21) })
    expect(within(fg).getByText('League 46.8%')).toBeInTheDocument()
    expect(within(fg).getByText('+5.1')).toHaveClass('pds-up')                   // percentage points over the league
    expect(fg.querySelector('.pds-league-mark')?.textContent).toBe('46.8')
    expect(axis(fg)).toEqual(['52', '40'])
    // No league average: no baseline, no green or red, and a flat run still draws.
    expect(usg.querySelector('.pds-league')).toBeNull()
    expect(usg.querySelector('clipPath')).toBeNull()
    expect(within(usg).getByText('No league average')).toBeInTheDocument()
    expect(legs(usg).map((leg) => leg.getAttribute('points')).join(' ')).not.toContain('NaN')
    // The line is a ticker: a rising leg is green, a falling one red, a flat one grey, and the last dot follows the last leg.
    expect(legs(pts).map((leg) => leg.getAttribute('stroke'))).toEqual(['#4ade80'])
    expect(legs(reb).map((leg) => leg.getAttribute('stroke'))).toEqual(['#ef4444'])
    expect(legs(usg).map((leg) => leg.getAttribute('stroke'))).toEqual(['#9ca3af'])
    expect(usg.querySelector('circle')?.getAttribute('fill')).toBe('#9ca3af')
    expect(within(screen.getByTestId('player-trends-legend')).getByText('Line: rising, falling')).toBeInTheDocument()
    expect(axis(usg)).toEqual(['32', '31'])
    // The legend names the baseline once.
    expect(within(screen.getByTestId('player-trends-legend')).getByText('League average')).toBeInTheDocument()
    // The number's color is a scale, and the legend draws it from low to high.
    const scale = screen.getByTestId('player-scale')
    expect(within(scale).getByText('−2.5 to +2.5')).toBeInTheDocument()
    expect(scale.querySelector('.pds-scale')?.getAttribute('style')).toContain('linear-gradient')
    // And the section says it is the whole season, not the last games.
    expect(screen.getByText('Season per night')).toBeInTheDocument()
    expect(screen.getByText(/Oct 22 – Nov 3 · 19 games · 5-game moving average · big number: season average/)).toBeInTheDocument()
  })

  it('leaves the strip out when there is nothing to chart', () => {
    render(<PlayerDossierShareCard dark={false} dossier={{ ...dossier, trends: [] }} />)
    expect(screen.queryByTestId('player-trends')).not.toBeInTheDocument()
  })

  it('draws who held him under every chart, a color a fantasy team', () => {
    const { rerender } = render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const legend = screen.getByTestId('player-owners')
    expect(within(legend).getByText('DORELIT')).toBeInTheDocument()
    expect(within(legend).getByText('Machlins team')).toBeInTheDocument()
    expect(within(legend).queryByText('Free agent')).not.toBeInTheDocument()
    // Last games: a run a team, labelled with its abbreviation.
    const chart = screen.getByTestId('player-form')
    const runs = [...chart.querySelectorAll('.pds-owners rect')].map((rect) => rect.getAttribute('fill'))
    expect(runs).toEqual(['#fbbf24', '#a78bfa'])
    expect(within(chart).getByText('LA')).toBeInTheDocument()
    expect(within(chart).getByText('MT')).toBeInTheDocument()
    // Small charts: a point a game, so the band is a slot a game under the line, his first games included.
    const [pts, , , usg] = [...screen.getByTestId('player-trends').children] as HTMLElement[]
    const band = [...pts.querySelectorAll('.pds-owners rect')]
    expect(band.map((rect) => rect.getAttribute('fill'))).toEqual(['#fbbf24', '#a78bfa'])
    const firstPoint = Number(pts.querySelector('.pds-run polyline')?.getAttribute('points')?.split(',')[0])
    expect(Math.abs(Number(band[0].getAttribute('x')) - firstPoint)).toBeLessThan(1)   // the band starts where the line does
    expect(within(pts).getByText('LA')).toBeInTheDocument()                  // a run wide enough carries its team's name
    expect(usg.querySelectorAll('.pds-owners rect')).toHaveLength(2)
    // A faint dotted rule runs up each chart where he changed teams: once here, between games five and six.
    const moves = [...pts.querySelectorAll('.pds-moves line')]
    expect(moves).toHaveLength(1)
    expect(moves[0].getAttribute('stroke-dasharray')).toBe('3 3')
    expect(moves[0].getAttribute('stroke')).toBe('#9ca3af')
    const points = [...pts.querySelectorAll('.pds-run polyline:not(.pds-warm)')].flatMap((leg) => (leg.getAttribute('points') ?? '').split(' ').map((point) => Number(point.split(',')[0])))
    const xs = [...new Set(points)].sort((a, b) => a - b)                    // games five, six and seven
    expect(Number(moves[0].getAttribute('x1'))).toBeGreaterThan(xs[0])
    expect(Number(moves[0].getAttribute('x1'))).toBeLessThan(xs[1])
    expect(chart.querySelectorAll('.pds-moves line')).toHaveLength(1)        // and once in the last games
    // Picked up from free agency, or dropped to it, is marked like a trade: a rule at every change of hands.
    const pickedUp = [null, null, null, 'LA', 'LA', null, 'MT']
    rerender(<PlayerDossierShareCard dark={false} dossier={{ ...dossier, owners: pickedUp, games: [{ ...dossier.games[0], owner: null, lineup: null }, dossier.games[1]] }} />)
    const tile = screen.getByTestId('player-trends').children[0]
    expect([...tile.querySelectorAll('.pds-owners rect')].map((rect) => rect.getAttribute('fill'))).toEqual(['#4b5563', '#fbbf24', '#4b5563', '#a78bfa'])
    expect(tile.querySelectorAll('.pds-moves line')).toHaveLength(3)          // FA to LA, LA to FA, FA to MT
    expect(screen.getByTestId('player-form').querySelectorAll('.pds-moves line')).toHaveLength(1)
    expect(within(screen.getByTestId('player-owners')).getByText('Free agent')).toBeInTheDocument()
    // A stat whose points do not line up with the games gets no band; a never-rostered player, none at all.
    rerender(<PlayerDossierShareCard dark={false} dossier={{ ...dossier, owners: ['LA', 'LA', 'MT'] }} />)
    expect(screen.getByTestId('player-trends').querySelector('.pds-owners')).toBeNull()
    rerender(<PlayerDossierShareCard dark={false} dossier={{ ...dossier, owners: dossier.owners.map(() => null), ownerTeams: [] }} />)
    expect(screen.queryByTestId('player-owners')).not.toBeInTheDocument()
    expect(document.querySelector('.pds-owners')).toBeNull()
    expect(document.querySelector('.pds-moves')).toBeNull()
  })

  it('draws his first games in grey: fewer than five games stand behind those points', () => {
    const { rerender } = render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const [pts] = [...screen.getByTestId('player-trends').children] as HTMLElement[]
    const warm = pts.querySelector('.pds-warm')
    expect(warm?.getAttribute('stroke')).toBe('#6b7280')
    expect(warm?.getAttribute('points')?.split(' ')).toHaveLength(5)          // through the fifth game, where the color begins
    // The green and red under the line start there too.
    const fill = pts.querySelector('polygon')?.getAttribute('points')?.split(' ')[0]
    expect(Number(fill?.split(',')[0])).toBeCloseTo(Number(warm?.getAttribute('points')?.split(' ')[4].split(',')[0]), 0)
    expect(within(screen.getByTestId('player-trends-legend')).getByText('First 4 games')).toBeInTheDocument()
    // Three games in: the whole line is still grey, and so is its dot.
    const early = dossier.trends.map((trend) => ({ ...trend, values: trend.values.slice(0, 3) }))
    rerender(<PlayerDossierShareCard dark={false} dossier={{ ...dossier, trends: early, owners: dossier.owners.slice(0, 3) }} />)
    const [first] = [...screen.getByTestId('player-trends').children] as HTMLElement[]
    expect(first.querySelectorAll('.pds-run polyline:not(.pds-warm)')).toHaveLength(0)
    expect(first.querySelector('.pds-warm')?.getAttribute('points')?.split(' ')).toHaveLength(3)
    expect(first.querySelector('circle')?.getAttribute('fill')).toBe('#6b7280')
    expect(first.querySelector('polygon')).toBeNull()
  })

  it('lights each of the last games he was on a fantasy team: in the lineup, or on the bench', () => {
    const { rerender } = render(<PlayerDossierShareCard dark={false} dossier={dossier} />)
    const chart = screen.getByTestId('player-form')
    const lights = (kind: string) => chart.querySelectorAll(`.pds-light--${kind}`)
    // One light a game and one more in the key beside the chart.
    expect(lights('started')).toHaveLength(2)
    expect(lights('bench')).toHaveLength(2)
    expect(lights('ir')).toHaveLength(0)
    expect(within(chart).getByText('Started')).toBeInTheDocument()
    expect(within(chart).getByText('Bench')).toBeInTheDocument()
    expect(within(chart).queryByText('IR')).not.toBeInTheDocument()
    // A night as a free agent has no light; with none at all the row goes.
    const free = dossier.games.map((game) => ({ ...game, owner: null, lineup: null }))
    rerender(<PlayerDossierShareCard dark={false} dossier={{ ...dossier, games: [free[0], dossier.games[1]] }} />)
    expect(lights('started')).toHaveLength(0)
    expect(lights('bench')).toHaveLength(2)
    rerender(<PlayerDossierShareCard dark={false} dossier={{ ...dossier, games: free }} />)
    expect(chart.querySelector('.pds-lights')).toBeNull()
  })

  it('renders a loading poster', () => {
    render(<PlayerDossierLoadingCard dark={false} />)
    expect(screen.getByText('Loading player report')).toBeInTheDocument()
  })
})