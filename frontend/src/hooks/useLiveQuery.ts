import { useState } from 'react'
import { livePollMs, type LiveBlock } from '../utils/live'

type LiveResult = { currentData?: { live?: LiveBlock } | undefined; error?: unknown }
type QueryHook<A, R extends LiveResult> = (arg: A, options: object) => R

/**
 * Wraps an RTK Query hook so it polls while the response's `live` block says
 * the day's games are not all over (how often: `livePollMs`), and not
 * otherwise. Hidden tabs do not poll. With no `live` block (a past day, or the
 * backend flag off) it never polls.
 *
 * A check that fails while there is a response to show is not reported as an
 * error: pages replace themselves with an error message, and the next check may work.
 */
export function useLiveQuery<A, R extends LiveResult>(
  useQuery: QueryHook<A, R>,
  arg: A,
  options: object = {},
): R {
  const [pollingInterval, setPollingInterval] = useState(0)
  const result = useQuery(arg, { ...options, pollingInterval, skipPollingIfUnfocused: true })
  // currentData, not data: after a switch from today to a past day, data is still
  // today's until the new response arrives, and would keep the past day polling.
  const wanted = livePollMs(result.currentData?.live)
  // Adjusting state during render: the interval follows what the last response said.
  if (wanted !== pollingInterval) setPollingInterval(wanted)
  if (result.error && result.currentData) return { ...result, error: undefined, isError: false }
  return result
}
