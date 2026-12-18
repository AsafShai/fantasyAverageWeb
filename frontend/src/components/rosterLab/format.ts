import { PERCENTAGE_CATEGORIES, type RankingCategory } from '../../utils/playerRankings'

export const categoryValue = (cat: RankingCategory, value: number, decimals = 2) =>
  PERCENTAGE_CATEGORIES.has(cat) ? `${(value * 100).toFixed(1)}%` : value.toFixed(decimals)

/** A change in a category, signed; a percentage moves in points. */
export function categoryChange(cat: RankingCategory, delta: number, decimals = 2): string {
  const sign = delta >= 0 ? '+' : '−'
  return PERCENTAGE_CATEGORIES.has(cat) ? `${sign}${Math.abs(delta * 100).toFixed(1)} pts` : `${sign}${Math.abs(delta).toFixed(decimals)}`
}
