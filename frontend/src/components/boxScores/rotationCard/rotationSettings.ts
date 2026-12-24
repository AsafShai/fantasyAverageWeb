import { useState, useEffect, useSyncExternalStore } from 'react'
import { MOBILE_QUERY, useMobileRedesign } from '../../../mobile/flag'

/** Remembered choices of the Rotation card, and the width it is drawn at. */

const OPEN_KEY = 'fw:box-rotation-open'

export function readOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1'
  } catch {
    return false
  }
}

export function writeOpen(open: boolean) {
  try {
    if (open) localStorage.setItem(OPEN_KEY, '1')
    else localStorage.removeItem(OPEN_KEY)
  } catch {
    // storage blocked: the card just starts collapsed next time
  }
}

const FOULS_KEY = 'fw:box-rotation-fouls'

/** Fouls on the timeline: on unless turned off. */
export function readFouls(): boolean {
  try {
    return localStorage.getItem(FOULS_KEY) !== '0'
  } catch {
    return true
  }
}

export function writeFouls(on: boolean) {
  try {
    if (on) localStorage.removeItem(FOULS_KEY)
    else localStorage.setItem(FOULS_KEY, '0')
  } catch {
    // storage blocked: fouls show again next time
  }
}

/** Rendered width of a track, for telling markers apart. `fallback` until measured. */
export function useTrackWidth(fallback: number): [(el: HTMLDivElement | null) => void, number] {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(entries => {
      for (const entry of entries) if (entry.contentRect.width > 0) setWidth(entry.contentRect.width)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  return [setEl, width > 0 ? width : fallback]
}

function subscribeWidth(cb: () => void) {
  const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(MOBILE_QUERY) : null
  mq?.addEventListener?.('change', cb)
  return () => mq?.removeEventListener?.('change', cb)
}

/** Phone layout below `md`, whatever the redesign flag says. */
export function usePhoneLayout(): boolean {
  const redesign = useMobileRedesign()
  const narrow = useSyncExternalStore(
    subscribeWidth,
    () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  )
  return redesign || narrow
}
