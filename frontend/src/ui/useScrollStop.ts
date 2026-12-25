import { useEffect, useRef, useState } from 'react'

const STOPS = 'a[href],button,input,select,textarea,summary,[tabindex]'

/**
 * Makes the box around a table a stop for the Tab key, so the arrow keys can scroll it.
 * Only while there is something to scroll and nothing inside takes the focus:
 * a box that fits, or one with links in it, needs no stop of its own.
 * Give `ref` to the table and `stop` to the box.
 */
export function useScrollStop(name: string | undefined, on: boolean) {
  const ref = useRef<HTMLTableElement>(null)
  const [needed, setNeeded] = useState(false)
  useEffect(() => {
    const table = ref.current
    const box = table?.parentElement
    if (!on || !table || !box || typeof ResizeObserver === 'undefined') return
    const sizes = new ResizeObserver(() => setNeeded(
      (box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1) && !box.querySelector(STOPS),
    ))
    sizes.observe(box)
    sizes.observe(table)
    return () => sizes.disconnect()
  }, [on])
  return { ref, stop: needed ? { tabIndex: 0, role: 'group', 'aria-label': name } : undefined }
}
