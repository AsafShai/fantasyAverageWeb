/** Percentage category → makes and attempts in a slate line's stats. */
const SHOOTING_KEYS: Record<string, readonly [string, string]> = {
  'FG%': ['FGM', 'FGA'],
  'FT%': ['FTM', 'FTA'],
  '3P%': ['3PM', '3PA'],
}

export type SlateStatsView = 'average' | 'total'

export interface SlateCategoryTotals {
  players: number
  /** Aggregated value per league category (percentages as 0–1 ratios). */
  categories: Record<string, number>
  /** Per-player means for counting stats; combined shooting percentages (null without attempts). */
  averages: Record<string, number | null>
  shooting: Partial<Record<string, { made: number; att: number }>>
}

/** Totals and per-player averages for the supplied players who played. */
export function slateCategoryTotals(
  lines: readonly Readonly<Record<string, number>>[],
  categories: readonly string[],
): SlateCategoryTotals | null {
  const players = lines.length
  if (players === 0 || categories.length === 0) return null

  const totals: SlateCategoryTotals = { players, categories: {}, averages: {}, shooting: {} }
  for (const cat of categories) {
    const pair = SHOOTING_KEYS[cat]
    if (pair) {
      const [madeKey, attKey] = pair
      let made = 0
      let att = 0
      for (const stats of lines) {
        made += stats[madeKey] ?? 0
        att += stats[attKey] ?? 0
      }
      // Dividing both makes and attempts by the player count leaves the same ratio.
      const percentage = att > 0 ? made / att : null
      totals.categories[cat] = percentage ?? 0
      totals.averages[cat] = percentage
      totals.shooting[cat] = { made, att }
    } else {
      const sum = lines.reduce((total, stats) => total + (stats[cat] ?? 0), 0)
      totals.categories[cat] = sum
      totals.averages[cat] = sum / players
    }
  }
  return totals
}

export function formatSlateCategoryValue(category: string, value: number | null | undefined): string {
  if (value == null) return '—'
  if (category.endsWith('%')) return `${(value * 100).toFixed(1)}%`
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10)
}

/** Identical display precision and shooting lines for Box Scores and Fantasy Night. */
export function slateCategoryDisplay(totals: SlateCategoryTotals, category: string, view: SlateStatsView) {
  const shot = totals.shooting[category]
  const value = view === 'average' ? totals.averages[category] : totals.categories[category]
  return {
    main: shot
      ? (shot.att > 0 ? `${((100 * shot.made) / shot.att).toFixed(1)}%` : '—')
      : formatSlateCategoryValue(category, value),
    sub: view === 'total' && shot ? `${shot.made}-${shot.att}` : undefined,
  }
}
