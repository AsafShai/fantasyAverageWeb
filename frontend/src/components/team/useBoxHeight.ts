import { useLayoutEffect, useRef, useState } from 'react'

/** The height of an element, kept up to date: what sticks beside or under it depends on it. */
export function useBoxHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => setHeight(box.offsetHeight))
    watch.observe(box)
    return () => watch.disconnect()
  }, [])
  return [ref, height] as const
}
