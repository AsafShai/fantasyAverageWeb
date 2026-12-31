import { Link } from 'react-router'
import { useFollowedWeights } from '../hooks/useCategoryWeights'
import { useCountWeights, useWeightsInUse } from '../hooks/useWeightsInUse'
import { weightSummary } from '../utils/categoryWeights'
import { orderCategories } from '../utils/statOrder'
import { SlidersIcon } from './SlidersIcon'
import { useSettingsOverlay } from './useSettingsOverlay'

/**
 * Under the header of both layouts: the weights that are not at 1, on every page
 * where something follows them. A page says so with FollowsWeights, or with a
 * WeightedMark on the one part that does.
 */
export function WeightsStripe() {
  const weights = useFollowedWeights()
  const inUse = useWeightsInUse()
  const overlay = useSettingsOverlay()
  if (!weights || !inUse) return null
  return (
    <Link
      to="/settings"
      data-testid="weights-stripe"
      onClick={e => {
        if (!overlay || e.metaKey || e.ctrlKey || e.shiftKey) return
        e.preventDefault()
        overlay.show()
      }}
      className="flex min-h-11 items-center justify-center gap-2 border-b border-line-amber bg-chip-amber px-3.5 py-1.5 text-compact text-on-chip-amber hover:bg-line-amber focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus sm:min-h-9"
    >
      <SlidersIcon className="h-4 w-4 shrink-0" />
      <span className="min-w-0 max-sm:flex-1">
        <span className="font-normal">Your weights: </span>
        <b className="font-bold">{weightSummary(orderCategories(Object.keys(weights)), weights, { limit: Infinity })}</b>
      </span>
      {/* The whole stripe is the link, so nothing in it looks like a button of its own. */}
      <span className="sr-only">Change</span>
      <span aria-hidden="true" className="shrink-0 text-lg/none font-semibold">›</span>
    </Link>
  )
}

/** For a page whose total Z and ranks all follow the weights: shows the stripe, and nothing here. */
export function FollowsWeights() {
  useCountWeights()
  return null
}
