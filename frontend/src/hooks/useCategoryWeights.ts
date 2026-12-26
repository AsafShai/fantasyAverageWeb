import { useMemo, useState } from 'react'
import { usePersistedState } from './usePersistedState'
import { cleanWeights, EVEN_WEIGHTS, sameWeights, type CategoryWeights } from '../utils/categoryWeights'

/**
 * The category weights of the whole site, set on the Settings page and kept in
 * this browser. Every total Z and rank follows them, except on the two pages
 * that can try weights of their own (usePageWeights).
 *
 * The key is the one Player Rankings used before there was a Settings page, so
 * weights someone saved there are now their weights for the site.
 */
const GLOBAL_KEY = 'playerRankings.weights'

/** The pages with sliders of their own. Null in storage: the page follows the site's weights. */
const PAGE_KEYS = {
  rankings: 'playerRankings.pageWeights',
  trade: 'trade.pageWeights',
} as const
export type WeightsPage = keyof typeof PAGE_KEYS

export function useGlobalWeights(): [CategoryWeights, (next: CategoryWeights) => void] {
  const [saved, setSaved] = usePersistedState<CategoryWeights>(GLOBAL_KEY, EVEN_WEIGHTS)
  const weights = useMemo(() => cleanWeights(saved), [saved])
  return [weights, setSaved]
}

/** The site's weights for a page that only follows them, or undefined while every category is at 1. */
export function useFollowedWeights(): CategoryWeights | undefined {
  const [weights] = useGlobalWeights()
  return useMemo(() => (sameWeights(weights, {}) ? undefined : weights), [weights])
}

/** The merged Trade Analyzer kept its weights under a key of its own. Carry them over once, if they were changed. */
function tradeSeed(page: WeightsPage): CategoryWeights | undefined {
  if (page !== 'trade') return undefined
  try {
    if (localStorage.getItem('fw:trade.pageWeights') !== null) return undefined
    const old = cleanWeights(JSON.parse(localStorage.getItem('fw:tradeMerge.weights') ?? 'null'))
    return sameWeights(old, {}) ? undefined : old
  } catch {
    return undefined
  }
}

export interface PageWeights {
  /** What the page counts with: its own weights, or the site's while it has none. */
  weights: CategoryWeights
  global: CategoryWeights
  /** The page has weights of its own. */
  own: boolean
  /** Changes this page only. Weights equal to the site's make it follow them again. */
  setWeights: (next: CategoryWeights) => void
  backToGlobal: () => void
  saveToGlobal: () => void
  /** Takes the last save back. Null once there is nothing to take back. */
  undoSave: (() => void) | null
}

/** Weights a page starts from the site's, and can change without touching them. */
export function usePageWeights(page: WeightsPage): PageWeights {
  const [global, setGlobal] = useGlobalWeights()
  const [seed] = useState(() => tradeSeed(page))
  const [savedOwn, setOwn] = usePersistedState<CategoryWeights | null>(PAGE_KEYS[page], null, seed)
  const [beforeSave, setBeforeSave] = useState<{ global: CategoryWeights; own: CategoryWeights } | null>(null)
  const own = useMemo(() => {
    const clean = savedOwn && cleanWeights(savedOwn)
    return clean && !sameWeights(clean, global) ? clean : null
  }, [savedOwn, global])

  return useMemo(() => ({
    weights: own ?? global,
    global,
    own: own !== null,
    setWeights: next => {
      setOwn(sameWeights(next, global) ? null : next)
      setBeforeSave(null)
    },
    backToGlobal: () => {
      setOwn(null)
      setBeforeSave(null)
    },
    saveToGlobal: () => {
      if (!own) return
      setBeforeSave({ global, own })
      setGlobal({ ...global, ...own })
      setOwn(null)
    },
    undoSave: beforeSave && (() => {
      setGlobal(beforeSave.global)
      setOwn(beforeSave.own)
      setBeforeSave(null)
    }),
  }), [own, global, beforeSave, setOwn, setGlobal])
}
