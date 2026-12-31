import { statusKey } from '../../ui'
import InjuryBadge from '../InjuryBadge'
import { badgeFromStatus } from '../../utils/injuryBadges'

/** Injury badge of the back-to-back rest list. */

const DESKTOP_INJURY_STYLES: Record<string, string> = {
  Out: 'bg-chip-red text-on-chip-red',
  'Day-To-Day': 'bg-chip-orange text-on-chip-orange',
  Questionable: 'bg-chip-yellow text-on-chip-yellow',
  Doubtful: 'bg-chip-orange text-on-chip-orange',
  Probable: 'bg-chip-blue text-on-chip-blue',
}

export function injuryBadge(status: string, mobile: boolean, source?: 'report' | 'espn' | null, player = '') {
  const key = statusKey(status)
  if (key === 'ACTIVE' || key === 'AVAILABLE') return null
  if (source === 'espn') {
    return (
      <span className={`inline-flex shrink-0${mobile ? ' b2b-rest-mobile-injury' : ''}`}>
        <InjuryBadge info={badgeFromStatus(player, status, 'espn')} />
      </span>
    )
  }
  const cls = DESKTOP_INJURY_STYLES[status] ?? 'bg-sunken-2 text-ink-3'
  const size = mobile ? 'text-2xs' : 'text-3xs'
  return (
    <span
      className={`inline-flex shrink-0 px-1.5 py-0.5 rounded-full font-semibold whitespace-nowrap ${size} ${cls}${
        mobile ? ' b2b-rest-mobile-injury' : ''
      }`}
    >
      {status}
    </span>
  )
}
