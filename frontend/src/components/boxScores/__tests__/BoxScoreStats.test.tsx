import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { PlayerStatGrid, SlateTotalsStatGrid } from '../BoxScoreStats'

it('colors each scored category on a fixed scale and leaves unavailable or stale stats neutral', () => {
  const line = {
    name: 'Example Player', min: '32', usg: '24%', fg: '4-8', ft: '0-0', fg3: '3-6',
    pts: '11', reb: '6', ast: '2', stl: '1', blk: '0',
  }
  const scoredLine = {
    stats: { PTS: 11, REB: 6, AST: 2, STL: 1, BLK: 0, '3PM': 2, 'FG%': 0.5, FGM: 3, FGA: 6, 'FT%': 0, FTM: 0, FTA: 0 },
    categoryZ: { PTS: 3, REB: 1, AST: -1, STL: 0.2, BLK: NaN, '3PM': 2, 'FG%': 1, 'FT%': -1, MIN: 2, 'USG%': 2 },
  }
  const { rerender } = render(<PlayerStatGrid line={line} showUsage scoredLine={scoredLine} />)

  const tile = (stat: string) => screen.getByText(stat, { exact: true, selector: 'dt' }).parentElement!
  const strength = (stat: string) => Number.parseFloat(tile(stat).style.getPropertyValue('--bxs-heat'))
  expect(tile('PTS')).toHaveAttribute('data-z-heat', 'above')
  expect(tile('REB')).toHaveAttribute('data-z-heat', 'above')
  expect(tile('AST')).toHaveAttribute('data-z-heat', 'below')
  expect(strength('PTS')).toBe(100)
  expect(strength('REB')).toBeLessThan(strength('PTS'))
  expect(strength('REB')).toBe(strength('AST'))
  expect(tile('AST')).toHaveAttribute('title', 'AST Z-score -1.00')
  expect(tile('AST')).toHaveTextContent('Z-score -1.00')
  expect(tile('STL')).toHaveAttribute('title', 'STL Z-score +0.20')

  for (const stat of ['STL', 'BLK', '3PM', 'FG', 'FT', 'MIN', 'USG%']) {
    expect(tile(stat)).not.toHaveAttribute('data-z-heat')
  }
  for (const stat of ['3PM', 'FG', 'FT']) expect(tile(stat)).not.toHaveAttribute('title')

  rerender(<PlayerStatGrid line={{ ...line, fg: '3-6', fg3: '2-5' }} showUsage scoredLine={scoredLine} />)
  expect(tile('FG')).toHaveAttribute('data-z-heat', 'above')
  expect(tile('FG')).toHaveAttribute('title', 'FG Z-score +1.00')
  expect(tile('3PM')).toHaveAttribute('data-z-heat', 'above')
})

it('rounds combined shooting percentages the same way in Total and Average', () => {
  const totals = {
    players: 4,
    categories: { PTS: 100, 'FG%': 41 / 80, 'FT%': 0 },
    averages: { PTS: 25, 'FG%': 41 / 80, 'FT%': null },
    shooting: { 'FG%': { made: 41, att: 80 }, 'FT%': { made: 0, att: 0 } },
  }
  const { rerender } = render(<SlateTotalsStatGrid totals={totals} view="total" compareTo="league" />)
  const stat = (name: string) => screen.getByText(name, { selector: 'dt', exact: true }).parentElement!
  const value = (name: string) => stat(name).querySelector('.bxs-stat-value')
  expect(value('FG')).toHaveTextContent('51.3%')
  expect(stat('FG')).toHaveTextContent('41-80')
  expect(value('FT')).toHaveTextContent('—')
  expect(value('PTS')).toHaveTextContent('100')

  rerender(<SlateTotalsStatGrid totals={totals} view="average" compareTo="league" />)
  expect(value('FG')).toHaveTextContent('51.3%')
  expect(stat('FG')).not.toHaveTextContent('41-80')
  expect(value('FT')).toHaveTextContent('—')
  expect(value('PTS')).toHaveTextContent('25')
})
