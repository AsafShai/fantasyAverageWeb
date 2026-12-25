import { useEffect, useRef, type RefObject } from 'react'
import { announce, spokenText } from './announce'

/**
 * Says the new order after a click on a column header. Screen readers know
 * `aria-sort`, but most only read it on the next visit to the header.
 */
export function useSortSpoken(header: RefObject<HTMLElement | null>, dir: 'asc' | 'desc' | null) {
  const before = useRef(dir)
  useEffect(() => {
    if (before.current === dir) return
    before.current = dir
    if (!dir) return
    const name = header.current?.getAttribute('aria-label') ?? spokenText(header.current)
    announce(`Sorted by ${name}, ${dir === 'asc' ? 'ascending' : 'descending'}`)
  }, [header, dir])
}
