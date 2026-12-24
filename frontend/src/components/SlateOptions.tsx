import { FF_PAST_SLATES } from '../config/featureFlags'

/** The options of a Slate select: the live slate, the coming days, and past days when that debug flag is on. */
export function SlateOptions({ value, current, upcoming, past }: {
  value: string
  /** Day of the live slate; null when no games are scheduled, undefined while loading. */
  current: string | null | undefined
  upcoming: string[]
  past: string[]
}) {
  const live = value !== '' ? '' : current === undefined ? ' — loading…' : current ? ` — ${current}` : ' — no games scheduled'
  return (
    <>
      <option value="">Upcoming (live){live}</option>
      {upcoming.map(d => <option key={d} value={d}>{d}</option>)}
      {FF_PAST_SLATES && past.length > 0 && (
        <optgroup label="Past (debug)">
          {past.map(d => <option key={d} value={d}>{d}</option>)}
        </optgroup>
      )}
    </>
  )
}
