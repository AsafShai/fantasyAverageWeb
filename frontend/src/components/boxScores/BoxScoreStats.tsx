import type { CSSProperties } from 'react'
import type { BoxPlayerLine, SlatePlayerValue } from '../../types/boxScore'
import { DEFAULT_CATEGORIES } from '../../utils/playerRankings'
import { orderCategories } from '../../utils/statOrder'
import { signedZ } from './linesOfTheNightFormat'
import type { MySlateCategoryTotals } from './myPlayerGroups'
import { slateComparisonHeat, type SlateComparison, type SlateSeasonAverages } from './slateSeasonAverages'

export type SlateStatsView = 'average' | 'total'

type StatLine = Pick<BoxPlayerLine, 'name' | 'min' | 'fg' | 'fg3' | 'ft' | 'pts' | 'reb' | 'ast' | 'stl' | 'blk'> & { usg?: string }
type StatItem = {
  label: string
  main: string
  sub?: string
  z?: number
  benchmarks?: Record<SlateComparison, string>
  comparison?: { direction: 'above' | 'below'; strength: number; target: SlateComparison }
}
type ShootingPair = { made: number; att: number }
type ScoredLine = Pick<SlatePlayerValue, 'stats' | 'categoryZ'>

const DISPLAY_CATEGORIES = orderCategories(DEFAULT_CATEGORIES)
const CATEGORY_SHOOTING_LABEL: Record<string, string> = { 'FG%': 'FG', 'FT%': 'FT' }
const SHOOTING_STAT_KEYS: Partial<Record<string, readonly [string, string]>> = { 'FG%': ['FGM', 'FGA'], 'FT%': ['FTM', 'FTA'] }

function shootingPct(made: number, attempted: number): string | undefined {
  if (attempted <= 0) return undefined
  return `${((100 * made) / attempted).toFixed(1)}%`
}

function formatCategoryValue(cat: string, value: number): string {
  if (cat.endsWith('%')) return `${(value * 100).toFixed(1)}%`
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10)
}

function categoryItem(cat: string, value: string, shot?: ShootingPair, showShotLine = true): StatItem {
  const label = CATEGORY_SHOOTING_LABEL[cat] ?? cat
  if (!shot) return { label, main: value }
  return {
    label,
    main: shootingPct(shot.made, shot.att) ?? '—',
    sub: showShotLine ? `${shot.made}-${shot.att}` : undefined,
  }
}

function boxShootingPair(raw: string | undefined): ShootingPair | undefined {
  const match = raw?.trim().match(/^(\d+)\s*-\s*(\d+)$/)
  return match ? { made: Number(match[1]), att: Number(match[2]) } : undefined
}

function boxItems(line: StatLine, showUsage: boolean, scoredLine?: ScoredLine): StatItem[] {
  // Use the box for stats it carries: its live lines can arrive before the slate values.
  const { stats, categoryZ } = scoredLine ?? {}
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
      const shot = shooting[cat]
      const item = categoryItem(cat, box != null && box !== '' ? String(box) : value != null ? formatCategoryValue(cat, value) : '—', shot)
      const shotKeys = SHOOTING_STAT_KEYS[cat]
      // The box and slate poll separately. Don't paint a newer box stat with an older Z.
      const matches = shotKeys
        ? (stats?.[shotKeys[1]] ?? 0) > 0 && (!shot || (shot.made === stats?.[shotKeys[0]] && shot.att === stats?.[shotKeys[1]]))
        : box == null || box === '' || Number(box) === value
      const z = categoryZ?.[cat]
      return matches && item.main !== '—' && z != null && Number.isFinite(z) ? { ...item, z } : item
    }),
  ]
}

function categoryZHeat(z: number | undefined) {
  // Use one scale for every player and category: neutral below 0.5σ, full color at 3σ.
  if (z == null || Math.abs(z) < 0.5) return undefined
  return {
    direction: z > 0 ? 'above' : 'below',
    strength: Math.min(1, (Math.abs(z) - 0.5) / 2.5),
  }
}

function StatGrid({ items, label }: { items: StatItem[]; label: string }) {
  return (
    <div role="group" aria-label={label}>
      <dl className="bxs-stat-grid">
        {items.map(({ label: stat, main, sub, z, benchmarks, comparison }) => {
          const zHeat = categoryZHeat(z)
          const heat = comparison ?? zHeat
          const zLabel = z == null ? undefined : `Z-score ${signedZ(z)}`
          return (
            <div
              key={stat}
              className={benchmarks ? 'bxs-stat bxs-stat-with-benchmarks' : 'bxs-stat'}
              data-minutes={stat === 'MIN' || undefined}
              data-comparison={comparison?.direction}
              data-z-heat={zHeat?.direction}
              style={heat ? { '--bxs-heat': `${15 + 85 * heat.strength}%` } as CSSProperties : undefined}
              title={zLabel ? `${stat} ${zLabel}` : undefined}
            >
              <dt>{stat}</dt>
              <dd className="bxs-stat-main">
                <span className="bxs-stat-value">{main}</span>
                {zLabel && <span className="sr-only"> {zLabel}</span>}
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
          )
        })}
      </dl>
    </div>
  )
}

export function PlayerStatGrid({ line, showUsage = false, scoredLine }: {
  line: StatLine
  showUsage?: boolean
  scoredLine?: ScoredLine
}) {
  return <StatGrid label={`${line.name} line`} items={boxItems(line, showUsage, scoredLine)} />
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
    const item = categoryItem(cat, format(value), totals.shooting[cat], !average)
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
