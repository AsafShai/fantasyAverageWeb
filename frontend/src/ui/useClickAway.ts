import { useEffect, useRef, type RefObject } from 'react'
import { focusQuietly, justTabbed, usingKeyboard } from './inputMode'
import { openLayer } from './layers'

type Box = RefObject<Element | null>

/**
 * While `open`, calls `onAway` on a press outside the given element(s), when Tab
 * leaves them, and on Escape unless `escape` is false. For menus, popovers and
 * suggestion lists; a window that covers the page uses useDismiss.
 *
 * A keyboard user who closes it gets the focus back where it was on opening.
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
    const opener = document.activeElement as HTMLElement | null
    const onOutside = (event: Event) => {
      const now = latest.current
      const list = Array.isArray(now.boxes) ? now.boxes as readonly Box[] : [now.boxes as Box]
      if (!list.some(box => box.current?.contains(event.target as Node))) now.onAway('press')
    }
    const onFocus = (event: Event) => { if (justTabbed()) onOutside(event) }
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('focusin', onFocus)
    const closeLayer = escape ? openLayer({ onEscape: () => latest.current.onAway('escape') }) : undefined
    return () => {
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('focusin', onFocus)
      closeLayer?.()
      // The focused row went away with the list, which leaves the focus on the page itself.
      const lost = document.activeElement === null || document.activeElement === document.body
      if (lost && usingKeyboard() && opener !== document.body && opener?.isConnected) focusQuietly(opener)
    }
  }, [open, escape])
}
