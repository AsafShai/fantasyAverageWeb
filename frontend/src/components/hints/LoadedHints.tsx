import { useRef } from 'react'
import { useMyTeam } from '../../context/MyTeamContext'
import { useTeamHints } from '../../hooks/useTeamHints'
import { BottomSheet, Loading, Popover, SkeletonRows, useClickAway } from '../../ui'
import { BellButton } from './BellButton'
import { ManagerHints } from './ManagerHints'

interface LoadedHintsProps {
  teamId: number
  phone: boolean
  open: boolean
  onOpen: (open: boolean) => void
  className: string
}

/** The bell once the hints are read: how many there are, and the list. */
export default function LoadedHints({ teamId, phone, open, onOpen, className }: LoadedHintsProps) {
  const { myTeam } = useMyTeam()
  const hints = useTeamHints(teamId)
  const box = useRef<HTMLDivElement>(null)
  useClickAway(box, () => onOpen(false), { open: open && !phone })

  const list = hints.isReady
    ? <ManagerHints hints={hints} teamName={myTeam?.team_name ?? hints.teamName} layout={phone ? 'mobile' : 'desktop'} />
    : <Loading><SkeletonRows count={3} row="h-12" className="flex flex-col gap-2 pt-2" /></Loading>
  const button = <BellButton className={className} count={hints.expandAll.length} open={open} onClick={() => onOpen(!open)} />

  if (phone) {
    return (
      <>
        {button}
        <BottomSheet open={open} onClose={() => onOpen(false)} title="Manager hints">{list}</BottomSheet>
      </>
    )
  }
  return (
    <div ref={box} className="relative">
      {button}
      {open && (
        <Popover aria-label="Manager hints" className="mgr-bell-window absolute right-0 top-full z-50 mt-1.5 p-3.5">
          <h2 className="mgr-hints-title">Manager hints</h2>
          {list}
        </Popover>
      )}
    </div>
  )
}
