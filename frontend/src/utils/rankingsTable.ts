import type { RankingStats } from '../types/api'

/** Order and cell text of the standings and rankings table (desktop and phone). */

const PERCENTAGE_CATEGORIES = new Set(['FG%', 'FT%'])

// Matches the heatmap's category-cell formatting (Analytics.tsx) so the same
// stat reads identically in both places: 4 decimal places, percentages scaled to 0-100.
const formatAverageValue = (categoryKey: string, val: number) =>
  PERCENTAGE_CATEGORIES.has(categoryKey) ? (val * 100).toFixed(4) + '%' : val.toFixed(4)

export const formatDelta = (n: number) => (n % 1 === 0 ? Math.abs(n).toString() : Math.abs(n).toFixed(1))

/** Raw stat added (Totals standings), grey like GP's "+n" so it never reads as a ▲/▼ move. Zero shows nothing. */
export const formatStatAdded = (n: number) => `${n > 0 ? '+' : '−'}${formatDelta(n)}`

export type RankingsCellContext = {
  categoryKeys: string[]
  isStandings: boolean
  mode: 'averages' | 'totals'
}

export function getRankingCellDisplay(
  team: RankingStats,
  columnKey: string,
  ctx: RankingsCellContext,
): string | number | undefined {
  const { categoryKeys, isStandings, mode } = ctx
  const isCategoryColumn = categoryKeys.includes(columnKey)
  const value = isCategoryColumn
    ? (isStandings ? team.stats?.[columnKey] : team.category_ranks?.[columnKey])
    : (team[columnKey as keyof RankingStats] as number)

  if (typeof value !== 'number') return value

  if (isCategoryColumn && !isStandings) return value
  // A percentage is the same rate in totals mode, so it keeps the averages
  // formatting instead of collapsing to "0.5".
  if (isCategoryColumn && isStandings && (mode === 'averages' || PERCENTAGE_CATEGORIES.has(columnKey))) {
    return formatAverageValue(columnKey, value)
  }
  if (columnKey === 'gp') return value
  return value % 1 === 0 ? value.toString() : value.toFixed(1)
}

/** Rows ordered by a column: what the view shows of a category (stat or rank), another number, else the team name. */
export function sortRankings(
  rows: RankingStats[],
  key: string,
  order: 'asc' | 'desc',
  categoryKeys: string[],
  view: 'standings' | 'rankings',
): RankingStats[] {
  const valueOf = (row: RankingStats) =>
    categoryKeys.includes(key)
      ? (view === 'rankings' ? row.category_ranks : row.stats)?.[key]
      : row[key as keyof RankingStats]
  const sign = order === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const av = valueOf(a), bv = valueOf(b)
    if (typeof av === 'number' && typeof bv === 'number') return sign * (av - bv)
    const an = a.team.team_name.toLowerCase(), bn = b.team.team_name.toLowerCase()
    return an < bn ? -sign : an > bn ? sign : 0
  })
}
