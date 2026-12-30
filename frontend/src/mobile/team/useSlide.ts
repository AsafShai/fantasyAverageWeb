import { useCallback, useLayoutEffect, useRef, useState } from 'react'

/** At its start, slid to the right, or still: all of it fits. */
export type SlideAt = 'start' | 'moved' | 'still'

const placeOf = (box: HTMLElement): SlideAt =>
  box.scrollWidth - box.clientWidth < 8 ? 'still' : box.scrollLeft > 8 ? 'moved' : 'start'

/** Two strips (`head`, `body`) that slide sideways as one. `key`: what they show; another one starts from the left. */
export function useSlide(key: string) {
  const head = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<SlideAt>('still')

  // Where the other strip was put. Its own scroll event then says nothing new, and
  // answering it would pull the leading strip back and stop its glide.
  const put = useRef<{ box: HTMLElement; left: number } | null>(null)
  const follow = useCallback((from: HTMLElement | null, to: HTMLElement | null) => {
    if (!from || !to) return
    if (put.current?.box === from && Math.abs(from.scrollLeft - put.current.left) < 1) return
    to.scrollLeft = from.scrollLeft
    put.current = { box: to, left: to.scrollLeft }
    setAt(placeOf(from))
  }, [])
  const onHeadScroll = useCallback(() => follow(head.current, body.current), [follow])
  const onBodyScroll = useCallback(() => follow(body.current, head.current), [follow])
  /** To the far end, or back when already slid. */
  const onMore = useCallback(() => {
    const box = head.current
    box?.scrollTo({
      left: placeOf(box) === 'moved' ? 0 : box.scrollWidth,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  }, [])

  useLayoutEffect(() => {
    const box = head.current
    if (!box) return
    box.scrollLeft = 0
    if (body.current) body.current.scrollLeft = 0
    setAt(placeOf(box))
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => setAt(placeOf(box)))
    watch.observe(box)
    return () => watch.disconnect()
  }, [key])

  return { head, body, at, onHeadScroll, onBodyScroll, onMore }
}
