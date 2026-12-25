import { TOAST_MAX, TOAST_MS } from './roomShared'
import { PICK_TOAST, TOAST_NOTE } from '../draftRoom.tones'
import { teamLabel } from '../../../utils/mockDraft'

/** Short messages for the picks other teams just made. */

export type PickToast = {
  id: number
  pick: number
  team: number
  playerName: string
  fromQueue: boolean
}

export function PickToasts({
  toasts,
  userTeam,
  placement,
}: {
  toasts: PickToast[]
  userTeam: number
  placement: 'desktop' | 'mobile'
}) {
  const shown = (placement === 'desktop' ? toasts.filter((t) => t.fromQueue) : toasts).slice(
    placement === 'mobile' ? -2 : -TOAST_MAX,
  )
  if (shown.length === 0) return null
  return (
    <div
      className={
        placement === 'mobile'
          ? 'fixed inset-x-6 z-50 flex flex-col gap-1 items-stretch pointer-events-none bottom-[calc(4.5rem+env(safe-area-inset-bottom)+0.5rem)]'
          : 'fixed bottom-4 right-4 z-50 flex flex-col gap-2 items-end max-h-[70vh] overflow-y-auto pointer-events-auto'
      }
    >
      {shown.map((toast) => {
        const yours = toast.team === userTeam
        const compact = placement === 'mobile'
        const tone = PICK_TOAST[yours ? 'yours' : toast.fromQueue ? 'fromQueue' : 'other']
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto overflow-hidden shadow-xl w-full ${
              compact ? 'rounded-md max-w-[16rem] mx-auto' : 'rounded-lg max-w-xs w-72'
            } ${tone.box}`}
          >
            <div className={compact ? 'px-2.5 py-1.5 text-2xs font-semibold leading-snug' : 'px-4 py-3 text-sm font-semibold'}>
              {teamLabel(toast.team, userTeam)} picked {toast.playerName}
              {toast.fromQueue ? (
                <div className={`font-medium ${TOAST_NOTE} ${compact ? 'mt-0.5 text-3xs' : 'mt-1 text-xs'}`}>
                  Taken from your queue
                </div>
              ) : null}
            </div>
            <div className={`${compact ? 'h-0.5' : 'h-1'} w-full ${tone.track}`}>
              <div
                className={`h-full origin-left ${tone.bar}`}
                style={{ animation: `toast-timer-shrink ${TOAST_MS}ms linear forwards` }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}
