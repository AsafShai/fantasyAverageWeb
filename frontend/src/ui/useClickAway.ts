import { useEffect, useRef, type RefObject } from 'react'

type Box = RefObject<Element | null>

/**
 * While `open`, calls `onAway` on a press outside the given element(s), and on
 * Escape unless `escape` is false. For menus, popovers and suggestion lists; a
 * window that covers the page uses useDismiss.
 */
export function useClickAway(
  boxes: Box | readonly Box[],
  onAway: (how: 'press' | 'escape') => void,
  { open = true, escape = true }: { open?: boolean; escape?: boolean } = {},
) {
  const latest = useRef({ boxes, onAway })
  useEffect(() => { latest.current = { boxes, onAway } })

  useEffect(() => {
    if (!open) return
    const onPress = (event: Event) => {
      const now = latest.current
      const list = Array.isArray(now.boxes) ? now.boxes as readonly Box[] : [now.boxes as Box]
      if (!list.some(box => box.current?.contains(event.target as Node))) now.onAway('press')
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') latest.current.onAway('escape')
    }
    document.addEventListener('pointerdown', onPress)
    if (escape) document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPress)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, escape])
}
