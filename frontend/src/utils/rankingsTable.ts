import type { RankingStats, TeamRankChange } from '../types/api'

/** Order and cell text of the standings and rankings table (desktop and phone). */

const PERCENTAGE_CATEGORIES = new Set(['FG%', 'FT%'])

// Percentages scaled to 0-100.
const formatAverageValue = (categoryKey: string, val: number, decimals = 4) =>
  PERCENTAGE_CATEGORIES.has(categoryKey) ? (val * 100).toFixed(decimals) + '%' : val.toFixed(decimals)

export const formatDelta = (n: number) => (n % 1 === 0 ? Math.abs(n).toString() : Math.abs(n).toFixed(1))

/** Raw stat added (Totals standings), grey like GP's "+n" so it never reads as a ▲/▼ move. Zero shows nothing. */
export const formatStatAdded = (n: number) => `${n > 0 ? '+' : '−'}${formatDelta(n)}`

export type RankingsCellContext = {
  categoryKeys: string[]
  isStandings: boolean
  mode: 'averages' | 'totals'
  /** Decimals of an average, 4 unless a narrow cell needs fewer. */
  decimals?: number
}

export function getRankingCellDisplay(
  team: RankingStats,
  columnKey: string,
  ctx: RankingsCellContext,
): string | number | undefined {
  const { categoryKeys, isStandings, mode, decimals } = ctx
  const isCategoryColumn = categoryKeys.includes(columnKey)
  const value = isCategoryColumn
    ? (isStandings ? team.stats?.[columnKey] : team.category_ranks?.[columnKey])
    : (team[columnKey as keyof RankingStats] as number)

  if (typeof value !== 'number') return value

  if (isCategoryColumn && !isStandings) return value
  // A percentage is the same rate in totals mode, so it keeps the averages
  // formatting instead of collapsing to "0.5".
  if (isCategoryColumn && isStandings && (mode === 'averages' || PERCENTAGE_CATEGORIES.has(columnKey))) {
    return formatAverageValue(columnKey, value, decimals)
  }
  if (columnKey === 'gp') return value
  return value % 1 === 0 ? value.toString() : value.toFixed(1)
}

/**
 * The small line under a heatmap value: "(11) +118 ▲1" is the team's roto points in the
 * category, the stat added (Totals) and the places moved. Zero moves say nothing.
 */
export function heatNote(team: RankingStats, category: string, move: TeamRankChange | undefined, withStatAdded: boolean): string {
  const points = team.category_ranks?.[category]
  const added = withStatAdded ? move?.stat_deltas?.[category] : undefined
  const places = move?.categories[category]
  return [
    points == null ? '' : `(${points})`,
    added ? formatStatAdded(added) : '',
    places ? `${places > 0 ? '▲' : '▼'}${formatDelta(places)}` : '',
  ].filter(Boolean).join(' ')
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
