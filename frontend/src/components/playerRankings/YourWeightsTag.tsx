import { Link } from 'react-router'
import { useGlobalWeights } from '../../hooks/useCategoryWeights'
import { DEFAULT_CATEGORIES, type RankingCategory } from '../../utils/playerRankings'
import { weightSummary } from '../../utils/categoryWeights'
import { orderCategories } from '../../utils/statOrder'

/**
 * "Your weights: FT% punt · AST 1.3" on a page whose Z and ranks follow the
 * Settings page. Nothing while every category counts the same. The league's
 * `categories` when the page has them; `onGo` when leaving takes more than a
 * link, as from a sheet that has to close first.
 */
export function YourWeightsTag({ categories, onGo, className = '' }: {
  categories?: readonly RankingCategory[]
  onGo?: (path: string) => void
  className?: string
}) {
  const [weights] = useGlobalWeights()
  const league = categories?.length ? [...categories] : [...new Set([...DEFAULT_CATEGORIES, ...Object.keys(weights)])]
  const summary = weightSummary(orderCategories(league), weights, { even: '' })
  if (!summary) return null
  return (
    <Link
      to="/settings"
      onClick={onGo && (event => {
        event.preventDefault()
        onGo('/settings')
      })}
      title="Total Z and ranks here use your category weights. Change them in Settings."
      data-testid="your-weights"
      className={`inline-flex min-h-11 w-fit max-w-full items-center rounded-full text-xs font-semibold focus-visible:outline-2 focus-visible:outline-focus md:min-h-8 ${className}`.trim()}
    >
      <span className="min-w-0 truncate rounded-full bg-chip-amber px-2.5 py-1 text-on-chip-amber">
        Your weights: {summary}
      </span>
    </Link>
  )
}
