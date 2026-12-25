import { useEffect, useRef } from 'react'

/**
 * Everything open over the page, the newest last: windows, sheets, menus, lists.
 * Escape goes to the newest only, so a list inside a window closes before the
 * window does. Tab stays inside the newest window.
 */
export interface Layer {
  onEscape?: () => void
  /** Set by a window that covers the page: Tab does not leave this element. */
  trap?: () => HTMLElement | null
}

const layers: Layer[] = []

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]'

function tabStops(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.tabIndex >= 0 && !el.closest('[inert]') && isShown(el))
}

function isShown(el: HTMLElement) {
  // checkVisibility is missing in jsdom, where nothing has a size.
  return el.checkVisibility?.({ visibilityProperty: true }) ?? true
}

function keepTabInside(event: KeyboardEvent, root: HTMLElement) {
  const stops = tabStops(root)
  const active = document.activeElement as HTMLElement | null
  const inside = active !== null && root.contains(active)
  if (stops.length === 0) {
    event.preventDefault()
    root.focus()
    return
  }
  const first = stops[0]
  const last = stops[stops.length - 1]
  if (event.shiftKey ? !inside || active === first || active === root : !inside || active === last) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
  }
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && !event.defaultPrevented) {
    for (let i = layers.length - 1; i >= 0; i--) {
      if (!layers[i].onEscape) continue
      // Tells a page's own key handler that this Escape is used up.
      event.preventDefault()
      return layers[i].onEscape!()
    }
  }
  if (event.key === 'Tab' && !event.defaultPrevented) {
    for (let i = layers.length - 1; i >= 0; i--) {
      const root = layers[i].trap?.()
      if (root) return keepTabInside(event, root)
    }
  }
}

/** True while a menu, list or popover is open on top. A page's own arrow keys and Escape wait for it to close. */
export const isPopupOpen = () => layers.length > 0 && !layers[layers.length - 1].trap

/** Adds a layer on top; the returned function takes it off again. */
export function openLayer(layer: Layer) {
  if (layers.length === 0) document.addEventListener('keydown', onKey)
  layers.push(layer)
  return () => {
    const at = layers.indexOf(layer)
    if (at >= 0) layers.splice(at, 1)
    if (layers.length === 0) document.removeEventListener('keydown', onKey)
  }
}

/** While `open`, Escape closes it. For something that needs no more than that; see useClickAway and useDismiss. */
export function useEscape(open: boolean, onEscape: () => void) {
  const latest = useRef(onEscape)
  useEffect(() => { latest.current = onEscape })
  useEffect(() => open ? openLayer({ onEscape: () => latest.current() }) : undefined, [open])
}
