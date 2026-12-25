import { useEffect, useRef } from 'react'

let region: HTMLElement | null = null
let waiting: string[] = []
let timer: ReturnType<typeof setTimeout> | undefined

function liveRegion() {
  if (!region?.isConnected) {
    region = document.createElement('div')
    region.setAttribute('aria-live', 'polite')
    region.className = 'sr-only'
    // At the top of the page, so it never makes the page taller.
    region.style.cssText = 'top:0;left:0'
    document.body.append(region)
  }
  return region
}

/**
 * Says something to screen readers without showing it. Messages sent together are
 * read as one. For what a user just did, never for numbers that refresh by themselves.
 */
export function announce(message: string) {
  if (!message || waiting.includes(message)) return
  waiting.push(message)
  liveRegion().textContent = ''
  clearTimeout(timer)
  timer = setTimeout(() => {
    liveRegion().textContent = waiting.join('. ')
    waiting = []
  }, 150)
}

/** Drops what is still waiting to be said, so a test's timer cannot fire after its page is gone. */
export function dropAnnouncement() {
  clearTimeout(timer)
  waiting = []
}

/**
 * Announces `message` each time it changes, but not the one it starts with. `delay`
 * waits for typing to stop. Pass null while there is nothing to say.
 */
export function useAnnounce(message: string | null, delay = 500) {
  const said = useRef(message)
  useEffect(() => {
    if (message === null || message === said.current) return
    const id = setTimeout(() => {
      said.current = message
      announce(message)
    }, delay)
    return () => clearTimeout(id)
  }, [message, delay])
}

/** What a screen reader says for an element: its text without the parts hidden from it. */
export function spokenText(el: Element | null | undefined): string {
  if (!el) return ''
  const copy = el.cloneNode(true) as Element
  copy.querySelectorAll('[aria-hidden="true"],[data-tip]').forEach(part => part.remove())
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
}
