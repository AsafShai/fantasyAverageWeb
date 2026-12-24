import { useEffect, type RefObject } from 'react'
import { usingKeyboard } from './inputMode'

const CHOSEN = '[role="option"][aria-selected="true"],[role="menuitemradio"][aria-checked="true"]'
const FIRST = 'input:not([disabled]),[role="option"],[role^="menuitem"]:not([disabled])'

/**
 * Moves the focus into a list, menu or popover that a keyboard user just opened:
 * to its search box, the chosen row or the first one, else to the box itself
 * (give it `tabIndex={-1}`). Nothing moves after a click or a tap, or when it
 * opened by itself. `useClickAway` gives the focus back.
 */
export function useOpenFocus(box: RefObject<HTMLElement | null>, open = true) {
  useEffect(() => {
    const root = box.current
    if (!open || !root || !usingKeyboard()) return
    // Only when the button that opens it has the focus.
    if (document.activeElement?.getAttribute('aria-expanded') == null) return
    const search = root.querySelector<HTMLElement>('input[type="search"]:not([disabled])')
    ;(search ?? root.querySelector<HTMLElement>(CHOSEN) ?? root.querySelector<HTMLElement>(FIRST) ?? root).focus()
  }, [box, open])
}
