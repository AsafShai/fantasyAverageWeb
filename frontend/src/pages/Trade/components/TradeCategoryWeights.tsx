import { useState } from 'react'
import { WeightSliders } from '../../../components/playerRankings/WeightSliders'
import {
  CATEGORY_LABELS,
  effectiveRankingWeights,
  weightsDifferFromEven,
  type RankingCategory,
} from '../../../utils/playerRankings'
import { orderCategories } from '../../../utils/statOrder'

function weightSummary(categories: RankingCategory[], weights: Record<RankingCategory, number>): string {
  const changed = categories.filter(cat => (weights[cat] ?? 1) !== 1)
  if (changed.length === 0) return 'Every category at 1'
  const bits = changed.slice(0, 3).map(cat => {
    const label = CATEGORY_LABELS[cat] ?? cat
    const value = weights[cat] ?? 1
    return value === 0 ? `${label} punt` : `${label} ${value.toFixed(1)}`
  })
  const extra = changed.length > 3 ? ` · +${changed.length - 3}` : ''
  return bits.join(' · ') + extra
}

/**
 * The Player Rankings weight sliders, on the trade page. Collapsed while every
 * category is 1 so the comparison stays in view; open when a build is already
 * saved. The choice is the same record Player Rankings stores.
 */
export function TradeCategoryWeights({
  categories,
  weights,
  onChange,
  className = '',
}: {
  categories: RankingCategory[]
  weights: Record<RankingCategory, number>
  onChange: (weights: Record<RankingCategory, number>) => void
  className?: string
}) {
  const ordered = orderCategories(categories)
  const effective = effectiveRankingWeights(ordered, weights)
  const adjusted = weightsDifferFromEven(ordered, effective)
  // null until the user opens or closes it, so a saved build starts open
  // once the league categories arrive.
  const [open, setOpen] = useState<boolean | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const shown = open ?? adjusted

  if (ordered.length === 0) return null

  const reset = () => {
    onChange({ ...effective, ...Object.fromEntries(ordered.map(cat => [cat, 1])) })
    setResetKey(key => key + 1)
  }

  return (
    <section
      className={`rounded-xl border bg-white shadow-sm dark:bg-gray-800 ${adjusted ? 'border-amber-300 dark:border-amber-700' : 'border-gray-200 dark:border-gray-700'} ${className}`.trim()}
    >
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => setOpen(!shown)}
        className="flex w-full items-center gap-3 px-3 py-3 text-left min-h-11"
      >
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${adjusted ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-200' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`} aria-hidden="true">
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
            <path d="M3 5.75A.75.75 0 0 1 3.75 5h12.5a.75.75 0 0 1 0 1.5H3.75A.75.75 0 0 1 3 5.75ZM3 10a.75.75 0 0 1 .75-.75h12.5a.75.75 0 0 1 0 1.5H3.75A.75.75 0 0 1 3 10Zm0 4.25a.75.75 0 0 1 .75-.75h12.5a.75.75 0 0 1 0 1.5H3.75a.75.75 0 0 1-.75-.75Z" />
            <circle cx="7" cy="5.75" r="1.6" />
            <circle cx="13" cy="10" r="1.6" />
            <circle cx="9" cy="14.25" r="1.6" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">Category weights</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${adjusted ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`}>
              {adjusted ? 'Adjusted' : 'Even'}
            </span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">{weightSummary(ordered, effective)}</span>
        </span>
        <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${shown ? 'rotate-180' : ''}`}>
          <path fillRule="evenodd" d="M5.22 7.22a.75.75 0 0 1 1.06 0L10 10.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 8.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
        </svg>
      </button>
      {shown && (
        <div className="space-y-3 border-t border-gray-100 px-3 py-3 dark:border-gray-700">
          <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            Same sliders as Player Rankings, saved together. Rank and total Z on this page follow them. Set a category to 0 to punt it. Each category row keeps its own Z.
          </p>
          <WeightSliders
            key={`${ordered.join(',')}:${resetKey}`}
            categories={ordered}
            initialWeights={effective}
            onCommit={onChange}
          />
          {adjusted && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={reset}
                className="min-h-11 sm:min-h-0 rounded-md px-2 text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-gray-700"
              >
                Reset to even
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
