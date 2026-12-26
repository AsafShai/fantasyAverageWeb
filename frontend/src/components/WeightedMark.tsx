import { useFollowedWeights } from '../hooks/useCategoryWeights'
import { useCountWeights } from '../hooks/useWeightsInUse'
import { weightSummary } from '../utils/categoryWeights'
import { orderCategories } from '../utils/statOrder'
import InfoTip from './InfoTip'
import { SlidersIcon } from './SlidersIcon'

/**
 * On a page where only a part follows the weights from Settings: after the title
 * of that part. It also brings the stripe that names them (WeightsStripe), but
 * not from a window over the page. Nothing while every category counts the same.
 */
export function WeightedMark({ stripe = true }: { stripe?: boolean }) {
  const weights = useFollowedWeights()
  useCountWeights(stripe)
  if (!weights) return null
  return (
    <InfoTip
      title="Uses your category weights"
      body="Total Z and ranks here follow the weights in Settings (the gear at the top)."
      formula={weightSummary(orderCategories(Object.keys(weights)), weights, { limit: Infinity })}
      label="Uses your category weights"
      className="shrink-0 align-middle"
    >
      <span data-testid="weighted-mark" className="inline-flex h-6 items-center gap-0.5 rounded-md bg-chip-amber px-1 text-2xs font-semibold tracking-normal text-on-chip-amber sm:gap-1 sm:px-1.5">
        <SlidersIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        <span aria-hidden="true">Weighted</span>
      </span>
    </InfoTip>
  )
}
