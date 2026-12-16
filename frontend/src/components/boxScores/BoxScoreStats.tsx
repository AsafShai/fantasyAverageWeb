import type { CSSProperties } from 'react'
import type { BoxPlayerLine, SlatePlayerValue } from '../../types/boxScore'
import { DEFAULT_CATEGORIES } from '../../utils/playerRankings'
import { orderCategories } from '../../utils/statOrder'
import type { MySlateCategoryTotals } from './myPlayerGroups'
import { slateComparisonHeat, type SlateComparison, type SlateSeasonAverages } from './slateSeasonAverages'

export type SlateStatsView = 'average' | 'total'

type StatLine = Pick<BoxPlayerLine, 'name' | 'min' | 'fg' | 'fg3' | 'ft' | 'pts' | 'reb' | 'ast' | 'stl' | 'blk'> & { usg?: string }
type StatItem = {
  label: string
  main: string
  sub?: string
  benchmarks?: Record<SlateComparison, string>
  comparison?: { direction: 'above' | 'below'; strength: number; target: SlateComparison }
}
type ShootingPair = { made: number; att: number }

const DISPLAY_CATEGORIES = orderCategories(DEFAULT_CATEGORIES)
const CATEGORY_SHOOTING_LABEL: Record<string, string> = { 'FG%': 'FG', 'FT%': 'FT' }

function shootingPct(made: number, attempted: number): string | undefined {
  if (attempted <= 0) return undefined
  return `${((100 * made) / attempted).toFixed(1)}%`
}

function formatCategoryValue(cat: string, value: number): string {
  if (cat.endsWith('%')) return `${(value * 100).toFixed(1)}%`
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10)
}

function categoryItem(cat: string, value: string, shot?: ShootingPair): StatItem {
  const label = CATEGORY_SHOOTING_LABEL[cat] ?? cat
  if (!shot) return { label, main: value }
  return {
    label,
    main: shootingPct(shot.made, shot.att) ?? '—',
    sub: `${shot.made}-${shot.att}`,
  }
}

function boxShootingPair(raw: string | undefined): ShootingPair | undefined {
  const match = raw?.trim().match(/^(\d+)\s*-\s*(\d+)$/)
  return match ? { made: Number(match[1]), att: Number(match[2]) } : undefined
}

function boxItems(line: StatLine, showUsage: boolean, stats?: SlatePlayerValue['stats']): StatItem[] {
  // Use the box for stats it carries: its live lines can arrive before the slate values.
  const shooting: Partial<Record<string, ShootingPair>> = { 'FG%': boxShootingPair(line.fg), 'FT%': boxShootingPair(line.ft) }
  const counting: Partial<Record<string, string | number>> = {
    PTS: line.pts, REB: line.reb, AST: line.ast, STL: line.stl, BLK: line.blk, '3PM': boxShootingPair(line.fg3)?.made,
  }
  return [
    { label: 'MIN', main: line.min || '—' },
    ...(showUsage ? [{ label: 'USG%', main: line.usg || '—' }] : []),
    ...DISPLAY_CATEGORIES.map(cat => {
      const box = counting[cat]
      const value = stats?.[cat]
      return categoryItem(cat, box != null && box !== '' ? String(box) : value != null ? formatCategoryValue(cat, value) : '—', shooting[cat])
    }),
  ]
}

function StatGrid({ items, label }: { items: StatItem[]; label: string }) {
  return (
    <div role="group" aria-label={label}>
      <dl className="bxs-stat-grid">
        {items.map(({ label: stat, main, sub, benchmarks, comparison }) => (
          <div
            key={stat}
            className={benchmarks ? 'bxs-stat bxs-stat-with-benchmarks' : 'bxs-stat'}
            data-minutes={stat === 'MIN' || undefined}
            data-comparison={comparison?.direction}
            style={comparison ? { '--bxs-heat': `${15 + 85 * comparison.strength}%` } as CSSProperties : undefined}
          >
            <dt>{stat}</dt>
            <dd className="bxs-stat-main">
              <span className="bxs-stat-value">{main}</span>
              {comparison && (
                <>
                  <span className="bxs-stat-direction" aria-hidden="true">{comparison.direction === 'above' ? '▲' : '▼'}</span>
                  <span className="sr-only">
                    {` ${comparison.direction} ${comparison.target === 'league' ? 'league' : 'my team'} season average`}
                  </span>
                </>
              )}
            </dd>
            {sub && <dd className="bxs-stat-note">{sub}</dd>}
            {benchmarks && (
              <>
                <dd className="bxs-stat-benchmark"><span>League avg</span>{' '}<strong>{benchmarks.league}</strong></dd>
                <dd className="bxs-stat-benchmark"><span>My avg</span>{' '}<strong>{benchmarks.team}</strong></dd>
              </>
            )}
          </div>
        ))}
      </dl>
    </div>
  )
}

export function PlayerStatGrid({ line, showUsage = false, stats }: {
  line: StatLine
  showUsage?: boolean
  stats?: SlatePlayerValue['stats']
}) {
  return <StatGrid label={`${line.name} line`} items={boxItems(line, showUsage, stats)} />
}

export function SlateTotalsStatGrid({ totals, view, seasonAverages, compareTo }: {
  totals: MySlateCategoryTotals
  view: SlateStatsView
  seasonAverages?: SlateSeasonAverages
  compareTo: SlateComparison
}) {
  const average = view === 'average'
  const values = average ? totals.averages : totals.categories
  const items = DISPLAY_CATEGORIES.map((cat): StatItem => {
    const value = values[cat]
    const format = (stat: number | null | undefined) => stat == null ? '—' : formatCategoryValue(cat, stat)
    const item = categoryItem(cat, format(value), average ? undefined : totals.shooting[cat])
    if (!average || !seasonAverages) return item

    const benchmarks = { league: format(seasonAverages.league[cat]), team: format(seasonAverages.team[cat]) }
    // Compare at the displayed precision so visually equal values stay neutral.
    const heat = slateComparisonHeat(cat, Number.parseFloat(item.main), Number.parseFloat(benchmarks[compareTo]))
    return {
      ...item,
      benchmarks,
      comparison: heat ? { ...heat, target: compareTo } : undefined,
    }
  })
  return (
    <StatGrid label={`${average ? 'Average' : 'Combined'} box line for my players this slate`} items={items} />
  )
}
