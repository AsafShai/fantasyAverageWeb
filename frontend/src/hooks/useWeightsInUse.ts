import { useLayoutEffect, useSyncExternalStore } from 'react'

/** How many parts of the open page follow the weights from Settings right now. */
let users = 0
const listeners = new Set<() => void>()
const change = (by: number) => {
  users += by
  listeners.forEach(tell => tell())
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Counts the caller as a part that follows the weights, for as long as it is shown. */
export function useCountWeights(on = true) {
  // Before the paint, so the stripe is there with the page and not after it.
  useLayoutEffect(() => {
    if (!on) return
    change(1)
    return () => change(-1)
  }, [on])
}

export const useWeightsInUse = () => useSyncExternalStore(subscribe, () => users > 0)
