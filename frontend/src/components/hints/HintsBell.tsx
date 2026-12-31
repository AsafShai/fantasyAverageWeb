import { lazy, Suspense, useEffect, useState } from 'react'
import { FF_MANAGER_HINTS } from '../../config/featureFlags'
import { useMyTeam } from '../../context/MyTeamContext'
import { useSheetHistory } from '../../ui'
import { BellButton } from './BellButton'

const LoadedHints = lazy(() => import('./LoadedHints'))

/** Hints read the whole player list twice, so the page itself goes first. */
const WAIT_MS = 4000

/** Manager hints for "My team", in the site's top bar. Nothing without a chosen team. */
export function HintsBell({ phone = false, className }: { phone?: boolean; className: string }) {
  const { myTeamId } = useMyTeam()
  const [load, setLoad] = useState(false)
  const [opened, setOpened] = useState(false)
  const sheet = useSheetHistory('hints')
  const wanted = FF_MANAGER_HINTS && myTeamId != null

  useEffect(() => {
    if (!wanted || load) return
    const timer = window.setTimeout(() => setLoad(true), WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [wanted, load])

  if (!wanted) return null
  // On a phone the sheet is in the browser's history, so Back closes it.
  const open = phone ? sheet.open : opened
  const setOpen = (next: boolean) => {
    if (next) setLoad(true)
    if (!phone) setOpened(next)
    else if (next) sheet.show()
    else sheet.hide()
  }
  const button = <BellButton className={className} open={open} onClick={() => setOpen(!open)} />
  if (!load && !open) return button
  return (
    <Suspense fallback={button}>
      <LoadedHints key={myTeamId} teamId={myTeamId} phone={phone} open={open} onOpen={setOpen} className={className} />
    </Suspense>
  )
}
