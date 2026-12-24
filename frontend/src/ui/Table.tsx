import type { TableHTMLAttributes } from 'react'
import { cx } from './cx'

interface TableProps extends TableHTMLAttributes<HTMLTableElement> {
  /** Cell spacing. xl is for the few-column, full-page tables. */
  size?: 'sm' | 'md' | 'lg' | 'xl'
  /** caps: small grey capitals. plain: normal words. */
  head?: 'caps' | 'plain'
  /** Scrolls inside a box of 70% of the screen, with the header always in view. */
  tall?: boolean
  /** Keeps the first column in view while scrolling sideways. */
  pinned?: boolean
  /** Lines between the rows. */
  lines?: boolean
  /** Class of the scrolling box around the table. */
  boxClassName?: string
}

/**
 * Desktop table. Write plain thead / tbody / tr / th / td inside: they are
 * styled from here, and a cell only names what differs (text-center, a colour).
 * Sortable columns use `SortHeader`. Phone pages use `DataTable`.
 */
export function Table({
  size = 'md', head = 'caps', tall = false, pinned = false, lines = false, boxClassName, className, ...rest
}: TableProps) {
  return (
    <div className={cx('ui-table-box', tall && 'ui-table-tall', boxClassName)}>
      <table
        className={cx('ui-table', `ui-table-${size}`, `ui-table-head-${head}`, pinned && 'ui-table-pinned', lines && 'ui-table-lines', className)}
        {...rest}
      />
    </div>
  )
}
