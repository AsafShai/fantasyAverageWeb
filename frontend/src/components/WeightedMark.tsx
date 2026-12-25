import { useFollowedWeights } from '../hooks/useCategoryWeights'
import { weightSummary } from '../utils/categoryWeights'
import { orderCategories } from '../utils/statOrder'
import InfoTip from './InfoTip'
import { SlidersIcon } from './SlidersIcon'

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
      <span data-testid="weighted-mark" className="inline-flex h-6 items-center gap-0.5 rounded-md bg-chip-blue px-1 text-2xs font-semibold tracking-normal text-on-chip-blue sm:gap-1 sm:px-1.5">
        <SlidersIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        <span aria-hidden="true">Weighted</span>
      </span>
    </InfoTip>
  )
}
