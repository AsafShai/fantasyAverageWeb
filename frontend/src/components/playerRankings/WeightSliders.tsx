import { useWeightDraft } from '../../hooks/useWeightDraft'
import { CATEGORY_LABELS, type RankingCategory } from '../../utils/playerRankings'

/**
 * Category weight sliders shared by Player Rankings and Trade Analyzer.
 * Drag state stays here so a tick does not re-render the parent; the settled
 * value goes up through onCommit (debounced for drags, immediate for punt).
 */
export function WeightSliders({ categories, initialWeights, onCommit }: {
  categories: RankingCategory[]
  initialWeights: Record<RankingCategory, number>
  onCommit: (weights: Record<RankingCategory, number>) => void
}) {
  const { weights, isPunted, slide: handleSlide, togglePunt } = useWeightDraft(initialWeights, onCommit)

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
      {categories.map(cat => {
        const label = CATEGORY_LABELS[cat] ?? cat
        const punted = isPunted(cat)
        return (
          <div key={cat} className={`flex items-center gap-2 p-2 rounded-lg border ${punted ? 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20' : 'border-gray-200 dark:border-gray-600'}`}>
            <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 w-8">{label}</span>
            <input
              type="range"
              min={0}
              max={2}
              step={0.1}
              aria-label={`${label} weight`}
              value={punted ? 0 : weights[cat]}
              disabled={punted}
              onChange={e => handleSlide(cat, Number(e.target.value))}
              className="flex-1 accent-blue-600"
            />
            <span className="text-xs tabular-nums text-gray-500 w-6">{punted ? '—' : weights[cat].toFixed(1)}</span>
            <button
              type="button"
              aria-pressed={punted}
              onClick={() => togglePunt(cat)}
              className={`text-xs px-1.5 py-0.5 rounded font-medium ${punted ? 'bg-red-500 text-white' : 'bg-gray-200 dark:bg-gray-600 text-gray-700 dark:text-gray-300'}`}
            >
              {punted ? 'PUNT' : 'punt'}
            </button>
          </div>
        )
      })}
    </div>
  )
}
