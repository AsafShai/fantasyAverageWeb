import { useFollowedWeights } from '../hooks/useCategoryWeights'
import { weightSummary } from '../utils/categoryWeights'
import { orderCategories } from '../utils/statOrder'
import InfoTip from './InfoTip'
import { SlidersIcon } from './SlidersIcon'

/** The mark itself, for a tip that has more to say than WeightedMark's. */
export function WeightedBadge() {
  return (
    <span data-testid="weighted-mark" className="inline-flex h-6 items-center gap-1 rounded-md bg-chip-blue px-1 text-2xs font-semibold tracking-normal text-on-chip-blue sm:px-1.5">
      <SlidersIcon className="h-4 w-4" />
      <span aria-hidden="true" className="hidden sm:inline">Weighted</span>
    </span>
  )
}

/**
 * After the title of a page, or of the one section of it, whose total Z and
 * ranks follow the weights from Settings. Tapped, it says so and names them.
 * Nothing while every category counts the same.
 */
export function WeightedMark() {
  const weights = useFollowedWeights()
  if (!weights) return null
  return (
    <InfoTip
      title="Uses your category weights"
      body="Total Z and ranks here follow the weights in Settings (the gear at the top)."
      formula={weightSummary(orderCategories(Object.keys(weights)), weights, { limit: Infinity })}
      label="Uses your category weights"
      className="shrink-0 align-middle"
    >
      <WeightedBadge />
    </InfoTip>
  )
}
