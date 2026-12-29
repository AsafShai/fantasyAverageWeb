import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/helpers'
import type { Player } from '../../../types/api'
import type { RankedPlayer, RankingCategory } from '../../../utils/playerRankings'
import { RankingsTable } from '../RankingsTable'
import { rankingTexts, sortRankedRows, type RankedRow } from '../rankingsTableShared'
import { rankingColumnGroups, withShotVolume } from '../rankingColumns'

const CATS: RankingCategory[] = ['PTS', 'FG%']
const abbrev = (teamId: number) => `T${teamId}`
const row = (i: number, extra: Partial<RankedRow> = {}): RankedRow => ({
  rank: i + 1,
  ranked: {
    player: {
      player_id: i, player_name: `Player ${i}`, pro_team: 'BOS', positions: ['C'], team_id: 1, fantasy_team_name: 'One',
      stats: { gp: 10, minutes: 300, pts: 250, fg_percentage: 0.5, fgm: 91, fga: 182 },
    } as unknown as Player,
    totalZ: 1.234,
    zScores: { PTS: 0.5, 'FG%': -0.5 },
  } as unknown as RankedPlayer,
  ...extra,
})
const ROWS = Array.from({ length: 300 }, (_, i) => row(i))

function show(rows: RankedRow[], rawColumns?: RankingCategory[]) {
  return renderWithProviders(
    <RankingsTable
      rows={rows} categories={CATS} rawColumns={rawColumns} sortCol="rank" sortAsc onSort={() => {}} showGain={false} displayMode="per_game"
      isPunted={() => false} fantasyAbbrev={abbrev} isMyTeam={() => false}
    />,
  )
}

describe('RankingsTable', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(600)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 0, height: 40 } as DOMRect)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('draws the rows near the screen of a long list, and tells screen readers how many there are', () => {
    const { container } = show(ROWS)
    const drawn = container.querySelectorAll('tbody tr[data-row]').length
    expect(drawn).toBeGreaterThan(15)
    expect(drawn).toBeLessThan(120)
    expect(screen.getByRole('table')).toHaveAttribute('aria-rowcount', '301')
    // The space of the others is as wide as the table.
    const gap = container.querySelector('tbody tr[data-gap] > td[colspan]')
    expect(gap).toHaveAttribute('colspan', String(container.querySelectorAll('thead th').length))
  })

  it('draws a short list whole', () => {
    const { container } = show(ROWS.slice(0, 50))
    expect(container.querySelectorAll('tbody tr')).toHaveLength(50)
  })
})

describe('rankingTexts', () => {
  it('has the text every cell shows', () => {
    show([row(0)])
    const texts = rankingTexts(CATS, 'per_game', abbrev).map(text => text(row(0)))
    const cells = screen.getAllByRole('cell').slice(1).map(cell => cell.textContent)
    expect(texts).toEqual(expect.arrayContaining([...cells, 'Player 0']))
  })
})

describe('makes and attempts', () => {
  const raw = withShotVolume(CATS)

  it('come right after their percentage, and not twice when the league scores them', () => {
    expect(withShotVolume(['FG%', 'FT%', 'PTS'])).toEqual(['FG%', 'FGM', 'FGA', 'FT%', 'FTM', 'FTA', 'PTS'])
    expect(withShotVolume(['FGM', 'FG%'])).toEqual(['FGM', 'FG%', 'FGA'])
    expect(withShotVolume(['PTS'])).toEqual(['PTS'])
  })

  it('are shown per game with no z-score column', () => {
    show([row(0)], raw)
    const headers = screen.getAllByRole('columnheader').map(head => head.textContent)
    expect(headers.slice(-7)).toEqual(['PTS', 'FG%', 'FGM', 'FGA', 'GP', 'PTS_z', 'FG%_z'])
    expect(screen.getByRole('cell', { name: '9.1' })).toHaveClass('text-ink-3')
    expect(screen.getByRole('cell', { name: '18.2' })).toHaveClass('text-ink-3')
    const texts = rankingTexts(CATS, 'per_game', abbrev, raw).map(text => text(row(0)))
    expect(texts).toEqual(expect.arrayContaining(['9.1', '18.2']))
  })

  it('sort, and can be hidden with the other stats', () => {
    const more = row(1)
    more.ranked.player.stats.fga = 200
    expect(sortRankedRows([row(0), more], 'FGA_raw', false, 'per_game').map(r => r.rank)).toEqual([2, 1])
    const groups = rankingColumnGroups({ categories: CATS, rawColumns: raw, label: c => c, minutesLabel: 'MPG', showGain: false })
    expect(groups.find(group => group.title === 'Stats')?.columns.map(c => c.id)).toEqual(['PTS_raw', 'FG%_raw', 'FGM_raw', 'FGA_raw'])
    expect(groups.find(group => group.title === 'Z-scores')?.columns.map(c => c.id)).toEqual(CATS)
  })
})
