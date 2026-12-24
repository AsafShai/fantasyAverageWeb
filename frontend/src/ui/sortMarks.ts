/** Arrow after the label; `idle` shows on the columns not sorted by. */
export interface SortMark { up: string; down: string; idle?: string; className?: string; idleClassName?: string }

export const TRIANGLES: SortMark = { up: '▲', down: '▼' }
export const ARROWS: SortMark = { up: '↑', down: '↓', className: 'ml-0.5' }
/** Keeps the arrow's room on every column, so sorting does not move them. */
export const STEADY_ARROWS: SortMark = { up: '↑', down: '↓', idle: '↑', idleClassName: 'invisible' }
