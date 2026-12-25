import { useWeightDraft } from '../hooks/useWeightDraft'
import type { CategoryWeights } from '../utils/categoryWeights'
import { CATEGORY_LABELS, type RankingCategory } from '../utils/playerRankings'

/** The phone's weight sliders, one category a row. Same drag state as the desktop WeightSliders. */
export function WeightRows({ categories, initialWeights, onCommit }: {
  categories: RankingCategory[]
  initialWeights: CategoryWeights
  onCommit: (weights: CategoryWeights) => void
}) {
  const { weights, isPunted, slide, togglePunt } = useWeightDraft(initialWeights, onCommit)
  return (
    <div>
      {categories.map(cat => {
        const label = CATEGORY_LABELS[cat] ?? cat
        const punted = isPunted(cat)
        return (
          <div key={cat} className="grid grid-cols-[40px_1fr_30px_auto] items-center gap-2 border-t border-mr-divider py-0.5 text-compact first:border-t-0">
            <b>{label}</b>
            <input
              type="range"
              min={0}
              max={2}
              step={0.1}
              aria-label={`${label} weight`}
              value={punted ? 0 : weights[cat]}
              disabled={punted}
              onChange={e => slide(cat, Number(e.target.value))}
              className={`m-0 h-11 w-full ${punted ? 'accent-mr-down opacity-60' : 'accent-(--mr-primary-2)'}`}
            />
            <span className="text-right text-xs tabular-nums text-mr-muted">{punted ? '—' : weights[cat].toFixed(1)}</span>
            <button
              type="button"
              aria-pressed={punted}
              onClick={() => togglePunt(cat)}
              className={`min-h-10 min-w-13 cursor-pointer rounded-[7px] px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--mr-primary-2) ${punted ? 'bg-mr-down text-white!' : 'bg-mr-sunken'}`}
            >
              {punted ? 'PUNT' : 'punt'}
            </button>
          </div>
        )
      })}
    </div>
  )
}
