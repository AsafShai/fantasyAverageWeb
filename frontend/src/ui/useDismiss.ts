import { useEffect, useRef, useState, type RefObject } from 'react'
import { focusQuietly } from './inputMode'
import { openLayer } from './layers'

type Target = RefObject<HTMLElement | null>

interface DismissOptions {
  /** The element that takes the focus on opening; otherwise the panel itself. */
  initialFocus?: Target
  /** Where Tab stays, when that is more than the panel. */
  tabArea?: Target
  /** Off for a menu that leaves the page behind free to scroll. */
  lockScroll?: boolean
}

/**
 * For a window that covers the page, from its mount to its unmount: takes the
 * focus, keeps Tab inside, stops the page behind from scrolling, closes on
 * Escape, and gives the focus back. `panel` needs `tabIndex={-1}`.
 */
export function useDismiss(onClose: () => void, panel: Target, { initialFocus, tabArea, lockScroll = true }: DismissOptions = {}) {
  const latest = useRef({ onClose, initialFocus, tabArea })
  useEffect(() => { latest.current = { onClose, initialFocus, tabArea } })
  // Read while rendering: an autofocused field inside takes the focus before any effect runs.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)

  useEffect(() => {
    const root = panel.current
    if (root && !root.contains(document.activeElement)) focusQuietly(latest.current.initialFocus?.current ?? root)
    const close = openLayer({
      onEscape: () => latest.current.onClose(),
      trap: () => (latest.current.tabArea ?? panel).current,
    })
    return () => {
      close()
      if (opener !== document.body && opener?.isConnected) focusQuietly(opener)
    }
  }, [panel, opener])

  useEffect(() => {
    if (!lockScroll) return
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = before }
  }, [lockScroll])
}
