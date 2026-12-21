import { useEffect } from 'react'
import { useGetCurrentNightQuery } from '../store/api/fantasyApi'

/** A little past the tip, so a clock a few seconds fast still finds it passed. */
const AFTER_TIP_MS = 5_000
/** setTimeout's ceiling (about 24.8 days). */
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/** Milliseconds until the night moves on at `nextTip`; null when no tip is known. */
export function untilNextTip(nextTip: string | null | undefined, now: number = Date.now()): number | null {
  if (!nextTip) return null
  const tip = Date.parse(nextTip)
  return Number.isNaN(tip) ? null : Math.max(0, tip + AFTER_TIP_MS - now)
}

/**
 * The night a page opens on with no date picked, from the backend: the latest
 * night a counting game has tipped off on (from its tip time). No polling:
 * asks once at the next night's first tip, which the backend already counts
 * as the new night, and again when the tab comes back to the foreground.
 */
export function useCurrentNight(skip: boolean) {
  const query = useGetCurrentNightQuery(undefined, { skip, refetchOnFocus: true })
  const nextTip = query.data?.next_tip
  const { refetch } = query

  useEffect(() => {
    if (skip) return
    const wait = untilNextTip(nextTip)
    if (wait == null) return
    const id = setTimeout(() => refetch(), Math.min(wait, MAX_TIMEOUT_MS))
    return () => clearTimeout(id)
  }, [skip, nextTip, refetch])

  return query
}
