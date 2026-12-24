import { useRef, type CSSProperties, type ReactNode } from 'react'
import { ariaSort } from './ariaSort'
import { cx } from './cx'
import { TRIANGLES, type SortMark } from './sortMarks'
import { spokenSign } from './spokenSign'
import { useSortSpoken } from './useSortSpoken'

interface SortHeaderProps {
  children: ReactNode
  /** This column is the one sorted by. */
  active: boolean
  dir: 'asc' | 'desc'
  onSort: () => void
  align?: 'left' | 'center' | 'right'
  mark?: SortMark
  title?: string
  /** What a screen reader says, when the heading is too short to be heard. */
  label?: string
  className?: string
  style?: CSSProperties
  buttonClassName?: string
}

const JUSTIFY = { left: '', center: 'justify-center', right: 'justify-end' }

/** Column header that sorts its table: keyboard usable, and read out as sorted. */
export function SortHeader({
  children, active, dir, onSort, align = 'left', mark = TRIANGLES, title, label, className, style, buttonClassName,
}: SortHeaderProps) {
  const button = useRef<HTMLButtonElement>(null)
  useSortSpoken(button, active ? dir : null)
  const arrow = active ? (dir === 'asc' ? mark.up : mark.down) : mark.idle
  return (
    <th
      scope="col"
      title={title}
      // On the cell, so its padding sorts too; the button makes it keyboard usable.
      onClick={onSort}
      aria-sort={ariaSort(active ? dir : null)}
      className={cx('ui-sort-cell', align !== 'left' && `ui-sort-cell-${align}`, className)}
      style={style}
    >
      <button ref={button} type="button" aria-label={label ?? spokenSign(children)} className={cx('ui-sort', JUSTIFY[align], buttonClassName)}>
        {children}
        {arrow && (
          <span aria-hidden="true" className={cx(mark.className, !active && mark.idleClassName)}>{arrow}</span>
        )}
      </button>
    </th>
  )
}
