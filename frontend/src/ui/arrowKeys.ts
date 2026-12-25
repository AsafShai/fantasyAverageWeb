import type { KeyboardEvent } from 'react'

interface ArrowKeysOptions {
  /** The items the keys move between, e.g. `[role="tab"]`. */
  items: string
  /** Picks the item it lands on, as tabs and radio buttons do. A list or a menu waits for Enter. */
  pick?: boolean
}

/**
 * Key handler for a group whose items are walked with the arrow keys: tabs, radio
 * buttons, menus, option lists. Put it on the box around them. Home and End go to
 * the ends, and moving past an end starts again from the other.
 */
export function arrowKeys({ items, pick = false }: ArrowKeysOptions) {
  return (event: KeyboardEvent<HTMLElement>) => {
    const list = [...event.currentTarget.querySelectorAll<HTMLElement>(items)].filter(el => !(el as HTMLButtonElement).disabled)
    if (list.length === 0) return
    // A link does nothing on Space, but a menu row should.
    if (event.key === ' ' && event.target instanceof HTMLAnchorElement) {
      event.preventDefault()
      event.target.click()
      return
    }
    const typing = event.target instanceof HTMLInputElement
    const at = list.indexOf((event.target as HTMLElement).closest<HTMLElement>(items) as HTMLElement)
    let next: number
    if (event.key === 'ArrowDown' || (event.key === 'ArrowRight' && !typing)) next = at + 1
    else if (event.key === 'ArrowUp' || (event.key === 'ArrowLeft' && !typing)) next = at < 0 ? -1 : at - 1
    else if (event.key === 'Home' && !typing) next = 0
    else if (event.key === 'End' && !typing) next = -1
    else return
    event.preventDefault()
    const target = list[(next + list.length) % list.length]
    target.focus()
    if (pick && target !== event.target) target.click()
  }
}
