import { useMemo } from 'react'
import { useGetInjuryBadgesQuery } from '../store/api/fantasyApi'
import type { InjuryBadgeInfo } from '../types/injury'
import { buildInjuryBadgeMap, injuryBadgeFor } from '../utils/injuryBadges'
import { easternToday } from '../utils/slateWindow'

const EMPTY = new Map<string, InjuryBadgeInfo>()
// The NBA report updates every 15 minutes.
const POLL_MS = 5 * 60 * 1000

/** Injury badges by normalized player name for an ET day (YYYY-MM-DD; today
 *  when omitted). Days before today have none: neither the NBA report nor ESPN
 *  says what a player's status was on a past day. */
export function useInjuryBadges(date?: string | null): Map<string, InjuryBadgeInfo> {
  const today = easternToday()
  const day = date && date > today ? date : today
  const isPast = !!date && date < today
  const { data } = useGetInjuryBadgesQuery(day === today ? undefined : day, {
    skip: isPast,
    pollingInterval: POLL_MS,
  })
  return useMemo(() => (isPast || !data ? EMPTY : buildInjuryBadgeMap(data.badges)), [data, isPast])
}

/** One player's badge for today, or null. */
export function usePlayerInjuryBadge(playerName: string | null | undefined): InjuryBadgeInfo | null {
  const badges = useInjuryBadges()
  return useMemo(() => injuryBadgeFor(badges, playerName), [badges, playerName])
}
