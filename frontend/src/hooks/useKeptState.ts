import { createContext, useContext, useEffect, useState, type Dispatch, type SetStateAction } from 'react'

const KeptStateContext = createContext<Map<string, unknown> | null>(null)

/** The layout's, which stays while the desktop and phone shells are switched. */
export const KeptStateProvider = KeptStateContext.Provider

/** The values pages asked to keep, forgotten when the page is left. */
export function useKeptValues(pathname: string): Map<string, unknown> {
  const [kept] = useState(() => new Map<string, unknown>())
  useEffect(() => () => kept.clear(), [kept, pathname])
  return kept
}

/**
 * useState that survives the switch between the desktop and the phone shell
 * (turning a phone, resizing a window), which mounts the page again.
 */
export function useKeptState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const kept = useContext(KeptStateContext)
  const [value, setValue] = useState<T>(() => (kept?.has(key) ? (kept.get(key) as T) : initial))
  useEffect(() => {
    kept?.set(key, value)
  }, [kept, key, value])
  return [value, setValue]
}
