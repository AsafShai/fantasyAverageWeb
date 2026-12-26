import { useMemo, useState } from 'react'
import { sameWeights, type CategoryWeights } from '../utils/categoryWeights'

/** The "Use my weights" choice of one share menu. The page keeps it, since the message and the players on the image can depend on it. */
export interface ShareWeights {
  /** The weights on offer, or undefined while every category is at 1: nothing to choose. */
  mine: CategoryWeights | undefined
  on: boolean
  setOn: (on: boolean) => void
  /** What the image counts with. Undefined: every category the same. */
  weights: CategoryWeights | undefined
}

/**
 * A share image counts every category the same, so everyone who gets one reads
 * the same scale, until the person making it ticks "Use my weights". Not
 * remembered: ShareCardButton unticks it each time the menu opens.
 */
export function useShareWeights(mine: CategoryWeights | undefined): ShareWeights {
  const [ticked, setOn] = useState(false)
  const offered = mine && !sameWeights(mine, {}) ? mine : undefined
  const on = ticked && offered !== undefined
  return useMemo(() => ({ mine: offered, on, setOn, weights: on ? offered : undefined }), [offered, on])
}
