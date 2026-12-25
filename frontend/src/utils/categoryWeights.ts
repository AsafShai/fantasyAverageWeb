import { CATEGORY_LABELS, DEFAULT_CATEGORIES, type RankingCategory } from './playerRankings'
import { orderCategories } from './statOrder'

/** How much each category counts in a total Z: 1 is normal, 0 punts it. */
export type CategoryWeights = Record<RankingCategory, number>

export const MAX_WEIGHT = 2

export const EVEN_WEIGHTS: CategoryWeights = Object.fromEntries(DEFAULT_CATEGORIES.map(cat => [cat, 1]))

/** What storage or a link holds, with anything that is not a weight from 0 to 2 left out. */
export function cleanWeights(raw: unknown): CategoryWeights {
  if (!raw || typeof raw !== 'object') return {}
  return Object.fromEntries(
    Object.entries(raw).filter(([, value]) => typeof value === 'number' && value >= 0 && value <= MAX_WEIGHT),
  )
}

/** The same weights: a category one side does not mention counts at 1. */
export function sameWeights(a: CategoryWeights, b: CategoryWeights): boolean {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(cat => (a[cat] ?? 1) === (b[cat] ?? 1))
}

/** "FT% punt · AST 1.3", the categories that are not at 1; `even` when every one is. */
export function weightSummary(
  categories: readonly RankingCategory[],
  weights: CategoryWeights,
  { limit = 3, even = 'Every category at 1' }: { limit?: number; even?: string } = {},
): string {
  const changed = categories.filter(cat => (weights[cat] ?? 1) !== 1)
  if (changed.length === 0) return even
  const bits = changed.slice(0, limit).map(cat => {
    const label = CATEGORY_LABELS[cat] ?? cat
    return weights[cat] === 0 ? `${label} punt` : `${label} ${weights[cat].toFixed(1)}`
  })
  return bits.join(' · ') + (changed.length > limit ? ` · +${changed.length - limit} more` : '')
}

/** What a share image says it counted with: it goes to people who can't open the settings behind it. */
export function weightsNote(weights: CategoryWeights | undefined): string {
  if (!weights || sameWeights(weights, {})) return 'All categories weighted equally'
  return `Weights: ${weightSummary(orderCategories(Object.keys(weights)), weights, { limit: Infinity })}`
}

/**
 * The weights as the API takes them ("AST:1.3,FT%:0"), or undefined when every
 * category is at 1: the server's own default, and one cached answer for everyone.
 */
export function weightsParam(weights: CategoryWeights | undefined): string | undefined {
  const changed = Object.entries(weights ?? {}).filter(([, value]) => value !== 1)
  if (changed.length === 0) return undefined
  return changed.map(([cat, value]) => `${cat}:${value}`).sort().join(',')
}
