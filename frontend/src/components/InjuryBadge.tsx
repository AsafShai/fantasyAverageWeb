import type { InjuryBadgeInfo } from '../types/injury'
import { injuryBadgeTitle } from '../utils/injuryBadges'

const STATUS_STYLE: Record<string, string> = {
  Out: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400',
  Doubtful: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400',
  Questionable: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400',
  Probable: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400',
}

/** ESPN statuses are drawn outlined (no fill) with an "ESPN" tag, so they never
 *  pass for the NBA report's solid badges. */
const ESPN_STYLE: Record<string, string> = {
  Out: 'border-red-600 text-red-700 dark:border-red-500 dark:text-red-400',
  'Day-To-Day': 'border-amber-600 text-amber-800 dark:border-amber-500 dark:text-amber-400',
}
const NEUTRAL_SOLID = 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
const NEUTRAL_OUTLINE = 'border-gray-500 text-gray-700 dark:border-gray-400 dark:text-gray-300'

/** An injury badge. Pass `info` (from useInjuryBadges) to get the source-aware
 *  look, with the source in the tooltip. A bare `status` renders the plain
 *  report-style badge. */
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
  const size = className ?? 'px-1.5 py-0.5 text-[10px]'
  const title = info ? injuryBadgeTitle(info) : undefined
  if (info?.source === 'espn') {
    return (
      <span
        className={`inline-flex items-stretch overflow-hidden rounded border font-medium leading-none ${ESPN_STYLE[label] ?? NEUTRAL_OUTLINE}`}
        title={title}
        aria-label={`${label} (ESPN status)`}
      >
        <span className="flex items-center border-r border-current px-1 text-[8px] font-semibold tracking-wide text-gray-500 dark:text-gray-400">
          ESPN
        </span>
        <span className={`inline-block ${size}`}>{label}</span>
      </span>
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
