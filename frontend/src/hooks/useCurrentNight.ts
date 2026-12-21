import { useEffect } from 'react'
import { useGetCurrentNightQuery } from '../store/api/fantasyApi'

/** Tip-offs run a little late: ask again this long after the scheduled tip. */
const AFTER_TIP_MS = 30_000
/** Once the tip is past and the night has not moved yet, ask this often. */
const WAITING_POLL_MS = 120_000
/** With no tip known (an off stretch), ask this often. */
const NO_TIP_POLL_MS = 30 * 60_000
/** setTimeout's ceiling (about 24.8 days). */
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/** Milliseconds until it is worth asking again for the night after `nextTip`; 0 or less once that is now. */
export function untilNextTip(nextTip: string | null | undefined, now: number = Date.now()): number | null {
  if (!nextTip) return null
  const tip = Date.parse(nextTip)
  return Number.isNaN(tip) ? null : tip + AFTER_TIP_MS - now
}

/**
 * How often to poll the current night: not at all while the next tip is
 * ahead (a timer asks once at the tip), every 2 minutes once it is past and
 * the night has not moved yet, every 30 minutes when no tip is known.
 */
export function currentNightPoll(nextTip: string | null | undefined, now: number = Date.now()): number {
  const wait = untilNextTip(nextTip, now)
  if (wait == null) return NO_TIP_POLL_MS
  return wait > 0 ? 0 : WAITING_POLL_MS
}

/**
 * The night a page opens on with no date picked, from the backend: the latest
 * night a counting game has tipped off on. Asks again at the next night's
 * first tip, and when the tab comes back to the foreground.
 */
export function useCurrentNight(skip: boolean) {
  const query = useGetCurrentNightQuery(undefined, { skip, refetchOnFocus: true })
  const nextTip = query.data?.next_tip
  const poll = skip || !query.data ? 0 : currentNightPoll(nextTip)
  const { refetch } = query

  useEffect(() => {
    if (skip) return
    const wait = untilNextTip(nextTip)
    if (wait == null || wait <= 0) return
    const id = setTimeout(() => refetch(), Math.min(wait, MAX_TIMEOUT_MS))
    return () => clearTimeout(id)
  }, [skip, nextTip, refetch])

  // Polling is a second subscription to the same query, so the waiting stays
  // out of the page's own pollingInterval logic.
  useGetCurrentNightQuery(undefined, { skip: skip || poll === 0, pollingInterval: poll })

  return query
}
