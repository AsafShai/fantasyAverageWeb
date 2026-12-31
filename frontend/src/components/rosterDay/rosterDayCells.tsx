import { ACTIVE_SLOT } from '../rosterDay.tones'

/** The Slot cell's content: IR pill, active-slot pill, or plain BE. */
export function SlotPill({ slot, activeTitle = 'Active lineup slot' }: { slot?: string | null; activeTitle?: string }) {
  if (slot === 'IR') {
    return <span className="rounded bg-tint-red px-1.5 py-0.5 text-xs font-medium text-danger ring-1 ring-inset ring-line-red" title="Injured reserve">IR</span>
  }
  if (slot && slot !== 'BE') {
    return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${ACTIVE_SLOT}`} title={activeTitle}>{slot}</span>
  }
  return <>{slot ?? '—'}</>
}
