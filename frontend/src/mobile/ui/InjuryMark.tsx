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

/** Injury status next to a name: 🩹 for Out, a short colored pill otherwise (mobile roster + hints).
 *  source "espn" (ESPN's status, used when the NBA report doesn't cover the
 *  player that day) is always a hollow pill tagged "ESPN", never the solid look. */
export function InjuryMark({ status, source, title }: { status?: string | null; source?: 'report' | 'espn'; title?: string }) {
  if (!status) return null
  const key = statusKey(status)
  if (key === 'ACTIVE' || key === 'AVAILABLE') return null
  if (source === 'espn') {
    return (
      <span
        className={`mr-pill mr-square mr-pill-espn ${STATUS_CLASS[key] ?? 'mr-pill-bench'}`}
        title={title ?? `${status} (ESPN status)`}
        aria-label={`${status} (ESPN status)`}
      >
        {SHORT_STATUS[key] ?? status}
      </span>
    )
  }
  if (key === 'OUT' || key === 'INJURY_RESERVE') {
    return (
      <span className="mr-tm-inj" title={title ?? status} role="img" aria-label={status}>
        🩹
      </span>
    )
  }
  return (
    <span className={`mr-pill mr-square ${STATUS_CLASS[key] ?? 'mr-pill-bench'}`} title={title ?? status} aria-label={status}>
      {SHORT_STATUS[key] ?? status}
    </span>
  )
}
