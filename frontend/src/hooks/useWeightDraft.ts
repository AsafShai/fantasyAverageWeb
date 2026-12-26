import { useEffect, useRef, useState } from 'react'
import type { RankingCategory } from '../utils/playerRankings'

type Weights = Record<RankingCategory, number>

/**
 * Local drag state for the Player Rankings category weight sliders. Ticking a
 * slider only re-renders the sliders; the settled value is pushed up through
 * `onCommit` (debounced 150 ms for drags, at once for punt toggles), so the
 * big rankings table re-renders once per change, not per tick.
 * Shared by the desktop sliders and the phone redesign.
 */
const NEUTRAL_WEIGHT = 1

/** A punt is weight 0. Remember the last real weight so turning the punt off can restore it. */
function rememberable(value: number | undefined): number {
  return value != null && value > 0 ? value : NEUTRAL_WEIGHT
}

export function useWeightDraft(initialWeights: Weights, onCommit: (weights: Weights) => void) {
  const [weights, setWeights] = useState(initialWeights)
  const weightsRef = useRef(initialWeights)
  // A category that is already 0 on load has no earlier weight to restore.
  // Remember 1 for it, which is the equal-weight default.
  const prevWeightsRef = useRef<Weights>(
    Object.fromEntries(
      (Object.keys(initialWeights) as RankingCategory[]).map(cat => [cat, rememberable(initialWeights[cat])]),
    ) as Weights,
  )
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
  }, [])

  const commit = (next: Weights, delay: number) => {
    weightsRef.current = next
    setWeights(next)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (delay === 0) onCommit(next)
    else debounceRef.current = setTimeout(() => onCommit(next), delay)
  }

  const isPunted = (cat: RankingCategory) => weights[cat] === 0

  const slide = (cat: RankingCategory, value: number) => {
    if (value > 0) prevWeightsRef.current = { ...prevWeightsRef.current, [cat]: value }
    commit({ ...weightsRef.current, [cat]: value }, 150)
  }

  const togglePunt = (cat: RankingCategory) => {
    const current = weightsRef.current[cat]
    if (current !== 0) prevWeightsRef.current = { ...prevWeightsRef.current, [cat]: current }
    const nextValue = current === 0 ? rememberable(prevWeightsRef.current[cat]) : 0
    commit({ ...weightsRef.current, [cat]: nextValue }, 0)
  }

  return { weights, isPunted, slide, togglePunt }
}

/**
 * The sliders keep their own drag state, so they have to start over when the
 * weights change from outside (a reset, an undo) but not for a change they made
 * themselves. Gives them their `key` and their `onCommit`.
 */
export function useSlidersKey(categories: RankingCategory[], weights: Weights, onChange: (weights: Weights) => void) {
  const shownBy = (w: Weights) => JSON.stringify(categories.map(cat => [cat, w[cat] ?? 1]))
  const current = shownBy(weights)
  const [sliders, setSliders] = useState({ showing: current, key: 0 })
  if (sliders.showing !== current) setSliders({ showing: current, key: sliders.key + 1 })
  const commit = (next: Weights) => {
    setSliders(({ key }) => ({ key, showing: shownBy(next) }))
    onChange(next)
  }
  return { key: sliders.key, commit }
}
