import { PERCENTAGE_CATEGORIES, type RankingCategory } from '../../utils/playerRankings'

export const signed = (value: number, digits = 2) => `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(digits)}`

export function ordinal(n: number): string {
  const tens = n % 100
  if (tens >= 11 && tens <= 13) return `${n}th`
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}

export const categoryValue = (cat: RankingCategory, value: number) =>
  PERCENTAGE_CATEGORIES.has(cat) ? `${(value * 100).toFixed(1)}%` : value.toFixed(1)

/** A gap between two rosters in a category; a percentage gap is in points. */
export const categoryGap = (cat: RankingCategory, gap: number) =>
  PERCENTAGE_CATEGORIES.has(cat) ? signed(gap * 100, 1) : signed(gap, 1)
