import { useEffect } from 'react'
import { announce } from './announce'

const SLOW_MS = 700

/** Says "Loading" when it takes long enough to notice, once for all placeholders on the page. */
export function useLoadingSpoken() {
  useEffect(() => {
    const id = setTimeout(() => announce('Loading'), SLOW_MS)
    return () => clearTimeout(id)
  }, [])
}
