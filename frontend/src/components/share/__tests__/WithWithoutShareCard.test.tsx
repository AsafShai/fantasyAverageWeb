import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { WithWithoutShareCard } from '../WithWithoutShareCard'
import { buildWithWithoutMessage, withoutModeLabel } from '../withWithoutMessage'
import type { TeammateRow } from '../../../utils/withWithout'

const row: TeammateRow = {
  player: {
    player_id: 1, name: 'Keyonte George', pos: 'G', two_way: false, approx: false,
    out_today: null, owner: null, lines: [],
  },
  withGroup: { games: 8, totals: { MIN: 160, PTS: 146, FGM: 45, FGA: 100, FTM: 14, FTA: 16 } },
  withoutGroup: { games: 6, totals: { MIN: 180, PTS: 147, FGM: 48, FGA: 100, FTM: 6, FTA: 9 } },
  withVals: { MIN: 20, 'USG%': 19, PTS: 18.25, 'FG%': 0.45, 'FT%': 14 / 16, TO: 2.1 },
  withoutVals: { MIN: 30, 'USG%': 21, PTS: 24.5, 'FG%': 0.48, 'FT%': 6 / 9, TO: 3.4 },
  deltas: { MIN: 10, 'USG%': 2, PTS: 6.25, 'FG%': 0.03, 'FT%': 6 / 9 - 14 / 16, TO: 1.3 },
  withCategoryZ: { PTS: -1, 'FG%': 0.75, 'FT%': 1.5, TO: 0.5 },
  withoutCategoryZ: { PTS: 1, 'FG%': 0.25, 'FT%': -0.5, TO: -0.5 },
  zWith: 0.12,
  zWithout: 0.84,
  zDelta: 0.72,
  small: false,
}

describe('WithWithoutShareCard', () => {
  const compared = [
    { player_id: 2, name: 'Lauri Markkanen' },
    { player_id: 3, name: 'Killian Hayes' },
  ]

  it('shows full player identities, split samples, role context and all league categories', () => {
    const { container } = render(<WithWithoutShareCard row={row} columns={['MIN', 'USG%', 'PTS', 'FG%', 'FT%', 'TO']}
      compared={compared} modeLabel="both sat" teamAbbr="UTA" season="2026-27" position="PG/SG" />)
    expect(screen.getByRole('heading', { name: 'Keyonte George' })).toBeVisible()
    expect(screen.getByText('Fantasy free agent')).toBeVisible()
    expect(screen.getByText(/2026-27/)).toBeVisible()
    expect(screen.getByText('UTA · PG/SG')).toBeVisible()
    const faces = container.querySelectorAll('.wwsp-face img')
    expect([...faces].map(img => img.getAttribute('src')?.match(/(\d+)\.png/)?.[1])).toEqual(['1', '2', '3'])
    expect(screen.getByText('Lauri Markkanen')).toBeVisible()
    expect(screen.getByText('Killian Hayes')).toBeVisible()
    const samples = within(screen.getByRole('region', { name: 'Games played by Keyonte George' }))
    expect(samples.getByText('8 games')).toBeVisible()
    expect(samples.getByText('6 games')).toBeVisible()
    expect(samples.getByText('All played')).toBeVisible()
    expect(samples.getByText('Both sat')).toBeVisible()
    expect(samples.getByText('+0.12')).toBeVisible()
    expect(samples.getByText('+0.84')).toBeVisible()
    expect(screen.getByText('+0.72')).toBeVisible()

    const context = within(screen.getByRole('region', { name: 'Playing time and scoring context' }))
    expect(context.getByText('+10.0')).not.toHaveAttribute('data-z')
    expect(context.getByText('+2.0%')).not.toHaveAttribute('data-z')
    expect(context.getByText('32.9')).toBeVisible()
    expect(context.getByText('29.4')).toBeVisible()
    expect(context.getByText('−3.5')).toBeVisible()
    const table = within(screen.getByRole('table'))
    expect(table.getByRole('rowheader', { name: 'PTS' })).toBeVisible()
    expect(table.getByText('18.3')).toHaveStyle({ color: 'rgb(249, 174, 188)' })
    expect(table.getByText('24.5')).toHaveStyle({ color: 'rgb(158, 238, 196)' })
    // The change is a solid chip in the recap's green, deep enough here (+2 Z) for ink type.
    expect(table.getByText('+6.3')).toHaveStyle({ backgroundColor: 'rgb(63, 187, 111)', color: 'rgb(11, 17, 32)' })
    // A milder one keeps white type.
    expect(table.getByText('+1.3')).toHaveStyle({ color: 'rgb(255, 255, 255)' })
    expect(table.getByRole('cell', { name: /45\.0%.*5\.6\/12\.5$/ })).toBeVisible()
    expect(table.getByRole('cell', { name: /48\.0%.*8\.0\/16\.7$/ })).toBeVisible()
    expect(table.getByRole('cell', { name: /87\.5%.*1\.8\/2\.0$/ })).toBeVisible()
    expect(table.getByRole('cell', { name: /66\.7%.*1\.0\/1\.5$/ })).toBeVisible()
    expect(table.getByText('45.0%')).toHaveAttribute('data-z', '0.75')
    expect(table.getByText('48.0%')).toHaveAttribute('data-z', '0.25')
    expect(table.getByText('+3.0%')).toHaveAttribute('data-z', '-0.5') // Raw % went up, but league impact went down.
    expect(table.getByText('−20.8%')).toHaveAttribute('data-z', '-2')
    expect(table.getByText('+1.3')).toHaveAttribute('data-z', '-1')
    expect(screen.getByText(/Changes use unrounded values/)).toBeVisible()
  })

  it('shows a small sample, handles missing stats and falls back when a headshot fails', () => {
    const { container } = render(<WithWithoutShareCard
      row={{ ...row, withGroup: { games: 8, totals: {} }, withoutGroup: { games: 1, totals: {} }, withVals: { PTS: 0 }, withoutVals: { PTS: 1 }, deltas: { PTS: 1 }, withCategoryZ: null, withoutCategoryZ: row.withoutCategoryZ, zWith: null, zWithout: null, zDelta: null }}
      columns={['MIN', 'USG%', 'FT%', 'PTS']} compared={[compared[0]]} modeLabel={null}
      teamAbbr="UTA" season="2026-27" />)
    expect(screen.getByText('1 game')).toBeVisible()
    // The flag sits on the side that is short of games, and only there.
    expect(screen.getAllByText('Small sample')).toHaveLength(1)
    expect(screen.getByText('Small sample').closest('[data-split]')).toHaveAttribute('data-split', 'without')
    expect(container.querySelector('.wwsp-change')).not.toHaveAttribute('data-tone')
    expect(screen.getByText('Played')).toBeVisible()
    expect(screen.getByText('Sat')).toBeVisible()
    expect(screen.getAllByRole('cell', { name: '—' })).toHaveLength(3)
    expect(screen.getByText('0.0')).not.toHaveAttribute('data-z')
    expect(screen.getByText('1.0')).toHaveAttribute('data-z', '1')
    expect(screen.getByText('+1.0')).not.toHaveAttribute('data-z')
    expect(container.querySelector('.wwsp-z-value[data-z="-0.5"]')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Playing time and scoring context' })).not.toBeInTheDocument()
    fireEvent.error(container.querySelector('.wwsp-face img')!)
    expect(screen.getByText('KG')).toBeVisible()
  })

  it('names the period when the split is not the whole season', () => {
    render(<WithWithoutShareCard row={row} columns={['PTS']} compared={[compared[0]]}
      modeLabel={null} teamAbbr="UTA" season="2026-27" period="Last 30 days" />)
    expect(screen.getByText('2026-27 · Last 30 days')).toBeVisible()
    expect(buildWithWithoutMessage('Keyonte George', 'Markkanen', null, 0.72, 8, 6, 'https://league.example', 'Last 30 days'))
      .toContain('8 with / 6 without · Last 30 days')
  })

  it('is one look in both themes: no element the dark site repaints', () => {
    const { container } = render(<WithWithoutShareCard row={row} columns={['PTS']} compared={[compared[0]]}
      modeLabel={null} teamAbbr="UTA" season="2026-27" />)
    expect(container.querySelector('footer')).not.toBeInTheDocument()
  })

  it('names the sitting rule only when more than one player is out', () => {
    expect(withoutModeLabel(1, 'all')).toBeNull()
    expect(withoutModeLabel(2, 'all')).toBe('both sat')
    expect(withoutModeLabel(2, 'any')).toBe('either sat')
    expect(withoutModeLabel(3, 'all')).toBe('all sat')
    expect(withoutModeLabel(3, 'any')).toBe('any sat')
  })

  it('writes a short caption with the link', () => {
    expect(buildWithWithoutMessage('Keyonte George', 'Markkanen & Hayes', 'both sat', 0.72, 8, 6, 'https://league.example/with-without')).toBe(
      [
        '*Keyonte George* without Markkanen & Hayes (both sat)',
        'Z change +0.72 · 8 with / 6 without',
        '🔗 https://league.example/with-without',
      ].join('\n'),
    )
  })
})
