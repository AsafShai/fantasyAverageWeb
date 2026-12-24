/** Left edge of a player row: suggested for this pick, in the queue, untouchable. */
export const ROW_EDGE = {
  suggested: 'border-l-4 border-l-blue-600',
  queued: 'border-l-4 border-l-blue-400',
  untouchable: 'border-l-4 border-l-amber-400',
} as const

/** The clock while another team picks. */
export const CLOCK_WAITING = 'bg-gray-900 text-white'

/** "Team picked X" pop-ups: same in light and dark. */
export const PICK_TOAST = {
  yours: { box: 'bg-accent text-white', track: 'bg-accent-deep', bar: 'bg-surface' },
  fromQueue: { box: 'bg-amber-900 text-white border border-amber-500', track: 'bg-amber-950', bar: 'bg-blue-400' },
  other: { box: 'bg-gray-900 text-white border border-gray-700', track: 'bg-scrim', bar: 'bg-blue-400' },
} as const
export const TOAST_NOTE = 'text-amber-200'
