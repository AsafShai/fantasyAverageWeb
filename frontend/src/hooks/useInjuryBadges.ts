import { useMemo } from 'react'
import { useGetInjuryBadgesQuery } from '../store/api/fantasyApi'
import type { InjuryBadgeInfo } from '../types/injury'
import { buildInjuryBadgeMap, injuryBadgeFor } from '../utils/injuryBadges'
import { easternToday, nbaSlateToday } from '../utils/slateWindow'

const EMPTY = new Map<string, InjuryBadgeInfo>()
// The NBA report updates every 15 minutes.
const POLL_MS = 5 * 60 * 1000

/** Injury badges by normalized player name for an ET day (YYYY-MM-DD; today
 *  when omitted). Past days have none: neither the NBA report nor ESPN says
 *  what a player's status was on a past day. After midnight ET last night is
 *  not past yet: its late games are still on, and its own report still counts.
 *  `loading`: not known yet who is out. */
export function useInjuries(date?: string | null): { badges: Map<string, InjuryBadgeInfo>; loading: boolean } {
  const today = easternToday()
  const isPast = !!date && date < nbaSlateToday()
  const day = date && !isPast ? date : today
  const { data, isLoading } = useGetInjuryBadgesQuery(day === today ? undefined : day, {
    skip: isPast,
    pollingInterval: POLL_MS,
  })
  const badges = useMemo(() => (isPast || !data ? EMPTY : buildInjuryBadgeMap(data.badges)), [data, isPast])
  return { badges, loading: isLoading }
}

export function useInjuryBadges(date?: string | null): Map<string, InjuryBadgeInfo> {
  return useInjuries(date).badges
}

/** One player's badge for today, or null. */
export function usePlayerInjuryBadge(playerName: string | null | undefined): InjuryBadgeInfo | null {
  const badges = useInjuryBadges()
  return useMemo(() => injuryBadgeFor(badges, playerName), [badges, playerName])
}
