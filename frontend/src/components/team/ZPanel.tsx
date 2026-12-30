import { useId, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { BottomSheet, Popover, useClickAway } from '../../ui'
import type { ScoreExplanation } from '../../utils/playerRankings'
import { zText } from '../../utils/teamBoard'
import { placePopover } from '../boxScores/placePopover'
import { BreakdownHeading, ZBreakdownBody } from '../boxScores/ZScoreBreakdown'

export interface ZDetail {
  key: string
  name: string
  playerId: number | null
  z: number
  explanation: ScoreExplanation
  live: boolean
  /** What the numbers are, for anything but one game. */
  about?: string
}

interface ZPanelProps {
  detail: ZDetail
  weights?: Readonly<Record<string, number>>
  onClose: () => void
}

/** Every category behind a Z, in a small window by the row it was opened from. */
export function ZPopover({ detail, weights, onClose, anchor }: ZPanelProps & { anchor: HTMLElement }) {
  const box = useRef<HTMLDivElement>(null)
  const from = useRef<HTMLElement | null>(anchor)
  const titleId = useId()
  useLayoutEffect(() => {
    from.current = anchor
    const place = () => { if (box.current) placePopover(anchor, box.current) }
    place()
    window.addEventListener('scroll', place, { passive: true })
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place)
      window.removeEventListener('resize', place)
    }
  }, [anchor, detail])
  // The row itself closes it too, so a press there must not count as outside.
  useClickAway([box, from], onClose)
  return createPortal(
    <Popover ref={box} aria-labelledby={titleId} className="fixed z-50 max-h-[calc(100dvh-1rem)] w-[34rem] max-w-[calc(100vw-1rem)] overflow-y-auto p-2.5" data-testid="z-panel">
      <div className="mb-1"><Heading detail={detail} nameId={titleId} /></div>
      <ZBreakdownBody explanation={detail.explanation} live={detail.live} columns={4} weights={weights} about={detail.about} />
    </Popover>,
    document.body,
  )
}

/** The same in a sheet, for a phone. */
export function ZSheet({ detail, weights, onClose, open }: Omit<ZPanelProps, 'detail'> & { detail: ZDetail | null; open: boolean }) {
  return (
    <BottomSheet open={open && detail !== null} onClose={onClose} title={detail?.name ?? 'Z score'} hideTitle>
      {detail && <Heading detail={detail} heading />}
      {detail && <ZBreakdownBody explanation={detail.explanation} live={detail.live} columns={2} weights={weights} about={detail.about} />}
    </BottomSheet>
  )
}

function Heading({ detail, nameId, heading }: { detail: ZDetail; nameId?: string; heading?: boolean }) {
  return (
    <BreakdownHeading
      name={detail.name}
      playerId={detail.playerId == null ? undefined : String(detail.playerId)}
      z={detail.z}
      displayZ={zText(detail.z)}
      nameId={nameId}
      heading={heading}
    />
  )
}
