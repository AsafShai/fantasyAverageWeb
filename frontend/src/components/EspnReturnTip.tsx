import type { ReactNode } from 'react'
import { usePlayerInjuryBadge } from '../hooks/useInjuryBadges'
import { useGetNextGamesQuery } from '../store/api/fantasyApi'
import { espnReturnBody } from '../utils/injuryBadges'
import { easternToday } from '../utils/slateWindow'
import InfoTip from './InfoTip'

/** Hover (desktop) or tap (desktop and phone) on an ESPN Out / Day-To-Day
 *  badge shows ESPN's projected return day. Other statuses render as they are. */
export function EspnReturnTip({
  status,
  returnDate,
  player,
  team,
  children,
}: {
  status?: string | null
  source?: 'report' | 'espn' | null
  returnDate?: string | null
  player?: string | null
  team?: string | null
  children: ReactNode
}) {
  const badge = usePlayerInjuryBadge(player)
  const date = returnDate ?? badge?.return_date ?? null
  const abbr = team || badge?.team
  const { data: nextGames } = useGetNextGamesQuery(undefined, { skip: !date })
  const nextGameDate = abbr ? nextGames?.teams[abbr]?.date : undefined
  const label = status?.trim() || 'Out'
  const name = player?.trim() || badge?.player || label
  return (
    <InfoTip
      title={name}
      body={espnReturnBody(date, { today: easternToday(), nextGameDate })}
      label={`${label} (ESPN status), return date`}
      className="shrink-0 align-middle"
      anchor
      fit
    >
      {children}
    </InfoTip>
  )
}
