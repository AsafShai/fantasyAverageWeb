import type { ComponentPropsWithRef, ReactNode, TableHTMLAttributes } from 'react'
import { cx } from './cx'
import { useScrollStop } from './useScrollStop'

/** What the scrolling box around a table can take, `data-*` included. */
export type TableBoxProps = ComponentPropsWithRef<'div'> & { [data: `data-${string}`]: string | undefined }

interface TableProps extends TableHTMLAttributes<HTMLTableElement> {
  /**
   * Cell spacing and text size. `dense` tightens on a narrow window, roomy is md with taller rows, xl is for the
   * few-column, full-page tables, `own` when every cell brings its own spacing.
   */
  size?: 'dense' | 'sm' | 'md' | 'roomy' | 'lg' | 'xl' | 'own'
  /** caps: small grey capitals. plain: normal words. own: the header cells bring their look. */
  head?: 'caps' | 'plain' | 'own'
  /** Scrolls inside a box of 70% of the screen, with the header always in view. */
  tall?: boolean
  /** Keeps the first column in view while scrolling sideways. */
  pinned?: boolean
  /** Lines between the rows. */
  lines?: boolean
  /** Name of the table, for screen readers only. */
  caption?: ReactNode
  /** Class of the scrolling box around the table. */
  boxClassName?: string
  /** Anything else the box needs: a ref, role, label. `false` when the page already has a box. */
  box?: TableBoxProps | false
}

/**
 * Desktop table. Write plain thead / tbody / tr / th / td inside: they are
 * styled from here, and a cell only names what differs (text-center, a colour).
 * Sortable columns use `SortHeader`. Phone pages use `DataTable`.
 */
export function Table({
  size = 'md', head = 'caps', tall = false, pinned = false, lines = false, caption, boxClassName, box, className, children, ...rest
}: TableProps) {
  const name = rest['aria-label'] ?? (typeof caption === 'string' ? caption : undefined)
  const { ref, stop } = useScrollStop(name, box !== false)
  const table = (
    <table
      ref={ref}
      className={cx(
        'ui-table',
        size !== 'own' && `ui-table-${size}`,
        head !== 'own' && `ui-table-head ui-table-head-${head}`,
        pinned && 'ui-table-pinned',
        lines && 'ui-table-lines',
        className,
      )}
      {...rest}
    >
      {caption && <caption className="sr-only">{caption}</caption>}
      {children}
    </table>
  )
  if (box === false) return table
  return (
    <div {...stop} {...box} className={cx('ui-table-box', tall && 'ui-table-tall', boxClassName)}>
      {table}
    </div>
  )
}
