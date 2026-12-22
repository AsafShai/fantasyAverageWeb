import { useWeightDraft } from '../../hooks/useWeightDraft'
import { CATEGORY_LABELS, type RankingCategory } from '../../utils/playerRankings'

/**
 * Category weight sliders shared by Player Rankings and Trade Analyzer.
 * Drag state stays here so a tick does not re-render the parent; the settled
 * value goes up through onCommit (debounced for drags, immediate for punt).
 */
export function WeightSliders({ categories, initialWeights, onCommit, maxColumns = 4 }: {
  categories: RankingCategory[]
  initialWeights: Record<RankingCategory, number>
  onCommit: (weights: Record<RankingCategory, number>) => void
  maxColumns?: 2 | 4
}) {
  const { weights, isPunted, slide: handleSlide, togglePunt } = useWeightDraft(initialWeights, onCommit)

  return (
    <div className="@container">
      <div className={`grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3 ${maxColumns === 4 ? 'lg:@min-[48rem]:grid-cols-4' : ''}`}>
        {categories.map(cat => {
          const label = CATEGORY_LABELS[cat] ?? cat
          const punted = isPunted(cat)
          return (
            <div key={cat} className={`flex min-w-0 items-center gap-2 rounded-lg border p-2 ${punted ? 'border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20' : 'border-gray-200 dark:border-gray-600'}`}>
              <span className="w-8 shrink-0 text-xs font-semibold text-gray-700 dark:text-gray-300">{label}</span>
              <input
                type="range"
                min={0}
                max={2}
                step={0.1}
                aria-label={`${label} weight`}
                value={punted ? 0 : weights[cat]}
                disabled={punted}
                onChange={e => handleSlide(cat, Number(e.target.value))}
                className="min-w-0 flex-1 accent-blue-600"
              />
              <span className="w-6 shrink-0 text-xs tabular-nums text-gray-500">{punted ? '—' : weights[cat].toFixed(1)}</span>
              <button
                type="button"
                aria-pressed={punted}
                onClick={() => togglePunt(cat)}
                className={`w-10 shrink-0 rounded px-1 py-0.5 text-center text-xs font-medium ${punted ? 'bg-red-500 text-white' : 'bg-gray-200 text-gray-700 dark:bg-gray-600 dark:text-gray-300'}`}
              >
                {punted ? 'PUNT' : 'punt'}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
