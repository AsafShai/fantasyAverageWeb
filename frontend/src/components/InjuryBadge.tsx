import type { InjuryBadgeInfo } from '../types/injury'
import { injuryBadgeTitle, isEspnReturnStatus } from '../utils/injuryBadges'
import { EspnReturnTip } from './EspnReturnTip'

const STATUS_STYLE: Record<string, string> = {
  Out: 'bg-chip-red text-danger-strong',
  Doubtful: 'bg-chip-red text-danger-strong',
  Questionable: 'bg-chip-amber text-warning-strong',
  Probable: 'bg-chip-amber text-warning-strong',
}

/** ESPN statuses are drawn outlined (no fill) with an "ESPN" tag, so they never
 *  pass for the NBA report's solid badges. */
const ESPN_STYLE: Record<string, string> = {
  Out: 'border-danger text-danger-strong',
  'Day-To-Day': 'border-caution text-on-chip-amber',
}
const NEUTRAL_SOLID = 'bg-sunken-2 text-ink-3'
const NEUTRAL_OUTLINE = 'border-muted text-ink-3'

/** An injury badge. Pass `info` (from useInjuryBadges) to get the source-aware
 *  look, with the source in the tooltip. A bare `status` renders the plain
 *  report-style badge. ESPN Out and Day-To-Day open a hint with the return date. */
export default function InjuryBadge({
  status,
  info,
  className,
}: {
  status?: string | null
  info?: InjuryBadgeInfo | null
  className?: string
}) {
  const label = info?.status ?? status
  if (!label) return null
  const size = className ?? 'px-1.5 py-0.5 text-3xs'
  const title = info ? injuryBadgeTitle(info) : undefined
  if (info?.source === 'espn') {
    const hint = isEspnReturnStatus(label, 'espn')
    const badge = (
      <span
        className={`inline-flex items-stretch overflow-hidden rounded border font-medium leading-none ${ESPN_STYLE[label] ?? NEUTRAL_OUTLINE}`}
        title={hint ? undefined : title}
        role="img"
        aria-label={`${label} (ESPN status)`}
      >
        <span className="flex items-center border-r border-current px-1 text-5xs font-semibold tracking-wide text-muted">
          ESPN
        </span>
        <span className={`inline-block ${size}`}>{label}</span>
      </span>
    )
    if (!hint) return badge
    return (
      <EspnReturnTip status={label} source="espn" returnDate={info.return_date} player={info.player} team={info.team}>
        {badge}
      </EspnReturnTip>
    )
  }
  return (
    <span
      className={`inline-block rounded font-medium leading-none ${size} ${STATUS_STYLE[label] ?? NEUTRAL_SOLID}`}
      title={title}
    >
      {label}
    </span>
  )
}
