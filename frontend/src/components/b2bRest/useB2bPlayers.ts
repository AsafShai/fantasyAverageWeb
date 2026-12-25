import { useState, useCallback, useSyncExternalStore } from 'react'
import type { TeamB2bRestPlayer } from '../../types/api'
import { MOBILE_QUERY } from '../../mobile/flag'

/** Paging and width of the back-to-back rest list. */

/** Paging, width and injury badge of the back-to-back rest list. */

/** Stacked rows: at most this many B2B tiles visible without horizontal scroll. */
export const MOBILE_B2B_VISIBLE_MAX = 8

export const DESKTOP_B2B_VISIBLE_MAX = 8
const B2B_PLAYERS_PAGE_SIZE = 5

export function useB2bPlayerPage(players: TeamB2bRestPlayer[]) {
  const [page, setPage] = useState(0)
  const pageCount = Math.max(1, Math.ceil(players.length / B2B_PLAYERS_PAGE_SIZE))
  const current = Math.min(page, pageCount - 1)
  const start = current * B2B_PLAYERS_PAGE_SIZE
  const pagePlayers = players.slice(start, start + B2B_PLAYERS_PAGE_SIZE)

  const goToPage = useCallback(
    (next: number) => setPage(Math.max(0, Math.min(next, pageCount - 1))),
    [pageCount],
  )

  return { pagePlayers, current, pageCount, goToPage, start, total: players.length }
}

export function usePhoneWidth() {
  return useSyncExternalStore(
    (onStoreChange) => {
      const mq = window.matchMedia(MOBILE_QUERY)
      mq.addEventListener('change', onStoreChange)
      return () => mq.removeEventListener('change', onStoreChange)
    },
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  )
}
