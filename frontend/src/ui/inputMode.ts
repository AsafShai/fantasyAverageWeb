let lastKey: string | null = null
// Tests without a page import this file too.
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', event => { lastKey = event.key }, true)
  document.addEventListener('pointerdown', () => { lastKey = null }, true)
}

/** True when the last thing the user touched was a key, not the mouse or the screen. */
export const usingKeyboard = () => lastKey !== null

/** True right after the Tab key moved the focus. */
export const justTabbed = () => lastKey === 'Tab'

/** Moves the focus. The page only scrolls to it for keyboard users: with a mouse or a finger nothing moves. */
export function focusQuietly(el: HTMLElement | null | undefined) {
  el?.focus({ preventScroll: !usingKeyboard() })
}
