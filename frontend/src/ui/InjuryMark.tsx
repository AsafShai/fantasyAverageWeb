import { EspnReturnTip } from '../components/EspnReturnTip'
import { isEspnReturnStatus } from '../utils/injuryBadges'
import { statusKey } from './statusKey'

const SHORT_STATUS: Record<string, string> = {
  OUT: 'OUT',
  INJURY_RESERVE: 'OUT',
  SUSPENDED: 'SUSP',
  DOUBTFUL: 'D',
  QUESTIONABLE: 'Q',
  DAY_TO_DAY: 'DTD',
  PROBABLE: 'P',
  SUSPENSION: 'SUSP',
}

const STATUS_CLASS: Record<string, string> = {
  DOUBTFUL: 'mr-pill-doubt',
  QUESTIONABLE: 'mr-pill-quest',
  DAY_TO_DAY: 'mr-pill-quest',
  PROBABLE: 'mr-pill-prob',
  SUSPENSION: 'mr-pill-out',
  SUSPENDED: 'mr-pill-out',
  OUT: 'mr-pill-out',
  INJURY_RESERVE: 'mr-pill-out',
}

/** Injury status as a short colored pill (mobile roster + hints).
 *  source "espn" (ESPN's status, used when the NBA report doesn't cover the
 *  player that day) is always a hollow pill tagged "ESPN", never the solid look.
 *  ESPN Out and Day-To-Day open a hint with the return date. */
export function InjuryMark({
  status,
  source,
  title,
  returnDate,
  player,
  hint = true,
}: {
  status?: string | null
  source?: 'report' | 'espn'
  title?: string
  returnDate?: string | null
  player?: string | null
  hint?: boolean
}) {
  if (!status) return null
  const key = statusKey(status)
  if (key === 'ACTIVE' || key === 'AVAILABLE') return null
  if (source === 'espn') {
    const showHint = hint && isEspnReturnStatus(status, source)
    const mark = (
      <span
        className={`mr-pill mr-square mr-pill-espn ${STATUS_CLASS[key] ?? 'mr-pill-bench'}`}
        title={showHint ? undefined : (title ?? `${status} (ESPN status)`)}
        role="img"
        aria-label={`${status} (ESPN status)`}
      >
        {SHORT_STATUS[key] ?? status}
      </span>
    )
    if (!showHint) return mark
    return (
      <EspnReturnTip status={status} source="espn" returnDate={returnDate} player={player}>
        {mark}
      </EspnReturnTip>
    )
  }
  return (
    <span className={`mr-pill mr-square ${STATUS_CLASS[key] ?? 'mr-pill-bench'}`} title={title ?? status} role="img" aria-label={status}>
      {SHORT_STATUS[key] ?? status}
    </span>
  )
}
