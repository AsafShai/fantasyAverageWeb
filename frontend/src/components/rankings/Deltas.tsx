import { formatDelta, formatStatAdded } from '../../utils/rankingsTable'

/** Changes beside a number in the standings. */

// Hangs off the right edge of its value, so values keep a straight column.
export const DELTA_CLASS = 'absolute left-full top-1/2 -translate-y-1/2 ml-1 text-3xs leading-none'

/** ▲/▼ change since the previous night, small beside a number; `showSame`
 * prints a dash for no change (rank and total), otherwise nothing is shown. */
export const Delta = ({ value, showSame = false }: { value: number | null | undefined; showSame?: boolean }) => {
  if (value == null) return null
  if (value > 0) return <span className={`${DELTA_CLASS} font-bold text-good`}>▲{formatDelta(value)}</span>
  if (value < 0) return <span className={`${DELTA_CLASS} font-bold text-danger`}>▼{formatDelta(value)}</span>
  return showSame ? <span className={`${DELTA_CLASS} text-faint`}>–</span> : null
}

export const StatAdded = ({ value }: { value: number | undefined }) => {
  if (value == null || value === 0) return null
  return <span className="ml-0.5 text-3xs text-muted">{formatStatAdded(value)}</span>
}

/** Inline mover deltas for card layout (avoids overflow from absolute positioning). */
export const InlineDelta = ({ value, showSame = false }: { value: number | null | undefined; showSame?: boolean }) => {
  if (value == null) return null
  if (value > 0) return <span className="ml-0.5 text-3xs font-bold text-good">▲{formatDelta(value)}</span>
  if (value < 0) return <span className="ml-0.5 text-3xs font-bold text-danger">▼{formatDelta(value)}</span>
  return showSame ? <span className="ml-0.5 text-3xs text-faint">–</span> : null
}
