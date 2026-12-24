import { lazy, useEffect, useState } from 'react'

/*
 * Search and the phone's player sheet open over any page but are not needed to
 * show one, so their code stays out of the first load. It is fetched once the
 * page is quiet, so the first tap does not wait for it.
 */
export const loadPalette = () => import('./CommandPalette')
export const loadSheet = () => import('../mobile/player/PlayerSheet')

export const CommandPalette = lazy(loadPalette)
export const PlayerSheet = lazy(loadSheet)

const QUIET_MS = 4000

/** True from the first time `open` is, so a closed overlay keeps its own state and closing. */
export function useOpenedOnce(open: boolean, load: () => Promise<unknown>): boolean {
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)
  useEffect(() => {
    const id = setTimeout(() => load().catch(() => {}), QUIET_MS)
    return () => clearTimeout(id)
  }, [load])
  return opened || open
}
