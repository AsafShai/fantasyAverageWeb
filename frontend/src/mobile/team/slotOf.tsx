import { SlotPill } from '../../ui'

export const slotOf = (slot?: string | null) => (slot ? <SlotPill slot={slot} /> : '—')
