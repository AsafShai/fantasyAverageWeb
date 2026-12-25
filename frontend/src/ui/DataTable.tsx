import { Fragment, useRef, type ReactNode, type CSSProperties, type TableHTMLAttributes } from 'react'
import { cx } from './cx'
import { MemoRow } from './MemoRow'
import { RowGap } from './RowGap'
import type { TableBoxProps } from './Table'
import { spokenSign } from './spokenSign'
import { useRowWindow } from './useRowWindow'
import { useScrollStop } from './useScrollStop'
import { useSortSpoken } from './useSortSpoken'

export type SortDir = 'asc' | 'desc'
export interface SortState {
  key: string
  dir: SortDir
}

export interface Column<R> {
  key: string
  header: ReactNode
  /** Plain-text header for screen readers when `header` is an icon/abbrev. */
  headerLabel?: string
  cell: (row: R, index: number) => ReactNode
  align?: 'left' | 'right' | 'center'
  /** Pinned to the left while the table scrolls sideways (first column). */
  pinned?: boolean
  sortable?: boolean
  /** Sort direction on first tap; stats usually start high→low. */
  firstDir?: SortDir
  className?: string
  cellStyle?: (row: R) => CSSProperties | undefined
  width?: number
}

interface DataTableProps<R> {
  columns: Column<R>[]
  rows: R[]
  rowKey: (row: R, index: number) => string
  /** Accessible table name, e.g. "Standings". */
  caption: string
  sort?: SortState | null
  onSortChange?: (sort: SortState) => void
  /** My-team row highlight. */
  isHighlighted?: (row: R) => boolean
  onRowClick?: (row: R) => void
  /**
   * Height cap. When set the table scrolls inside its box both ways and the
   * header stays visible; otherwise only sideways.
   */
  maxHeight?: number
  empty?: ReactNode
  className?: string
  /**
   * Extra content after a row, e.g. an expanded matchup panel. Return a whole
   * `<tr>` (span it with `colSpan={columns.length}`) or null.
   */
  renderAfterRow?: (row: R, index: number) => ReactNode
  /** Extra class on a body row, e.g. a tapped (spotlighted) team. */
  rowClassName?: (row: R) => string | undefined
  /**
   * For a long table that scrolls in its own box (`maxHeight`, or a `className` that caps it): draws only the rows near the screen. See `useRowWindow`.
   */
  windowTexts?: readonly ((row: R) => string)[]
  /** With `windowTexts`: the row has something under it from `renderAfterRow`. */
  isOpen?: (row: R) => boolean
}

interface PhoneTableProps extends TableHTMLAttributes<HTMLTableElement> {
  /** Table name for screen readers. */
  caption?: ReactNode
  boxClassName?: string
  /** Anything else the scrolling box needs: a ref, role, label. */
  box?: TableBoxProps
}

/**
 * The frame `DataTable` draws in, for a phone table that is not one row per item:
 * merged cells, group headings, a totals row between the rows. Write thead / tbody
 * inside, with `mr-pin` for the pinned column and `mr-l` / `mr-c` to align.
 */
export function PhoneTable({ caption, boxClassName, box, className, children, ...rest }: PhoneTableProps) {
  const { ref, stop } = useScrollStop(rest['aria-label'] ?? (typeof caption === 'string' ? caption : undefined), true)
  return (
    <div {...stop} {...box} className={cx('mr-tw', boxClassName)}>
      <table ref={ref} className={cx('mr-t', className)} {...rest}>
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  )
}

function SortButton({ dir, label, onClick, children }: { dir: SortDir | null; label?: string; onClick: () => void; children: ReactNode }) {
  const button = useRef<HTMLButtonElement>(null)
  useSortSpoken(button, dir)
  return (
    <button ref={button} type="button" className="mr-th-btn" onClick={onClick} aria-label={label}>
      {children}
      {dir && <span aria-hidden="true">{dir === 'asc' ? ' ▲' : ' ▼'}</span>}
    </button>
  )
}

/**
 * Phone data table: sticky header, pinned first column, sortable headers,
 * my-team row highlight. Sorting is controlled; pages keep the sort in the
 * URL like today.
 */
export function DataTable<R>({
  columns,
  rows,
  rowKey,
  caption,
  sort,
  onSortChange,
  isHighlighted,
  onRowClick,
  maxHeight,
  empty = 'No rows',
  className = '',
  renderAfterRow,
  rowClassName,
  windowTexts,
  isOpen,
}: DataTableProps<R>) {
  const view = useRowWindow(rows, { rowKey, texts: windowTexts, isOpen })
  const boxStyle: CSSProperties | undefined = maxHeight ? { maxHeight, overflowY: 'auto' } : undefined
  const alignCls = (c: Column<R>) => (c.align === 'left' ? 'mr-l' : c.align === 'center' ? 'mr-c' : '')

  const toggle = (c: Column<R>) => {
    if (!onSortChange) return
    const first = c.firstDir ?? 'desc'
    if (sort?.key === c.key) onSortChange({ key: c.key, dir: sort.dir === 'asc' ? 'desc' : 'asc' })
    else onSortChange({ key: c.key, dir: first })
  }

  const row = (r: R, i: number, extra?: object) => {
    const cls = `${isHighlighted?.(r) ? 'mr-me' : ''} ${onRowClick ? 'mr-click' : ''} ${rowClassName?.(r) ?? ''}`.trim()
    return (
      <tr className={cls || undefined} onClick={onRowClick ? () => onRowClick(r) : undefined} {...extra}>
        {columns.map((c) => {
          const ccls = `${c.pinned ? 'mr-pin' : ''} ${alignCls(c)} ${c.className ?? ''}`.trim()
          const style = c.cellStyle?.(r)
          return c.pinned ? (
            <th key={c.key} scope="row" className={ccls} style={style}>
              {c.cell(r, i)}
            </th>
          ) : (
            <td key={c.key} className={ccls || undefined} style={style}>{c.cell(r, i)}</td>
          )
        })}
      </tr>
    )
  }

  return (
    <PhoneTable caption={caption} boxClassName={className} box={{ style: boxStyle, tabIndex: 0, role: 'region', 'aria-label': caption }} {...view.tableProps}>
      <thead>
        <tr>
          {columns.map((c) => {
            const active = sort?.key === c.key
            const ariaSort = active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : c.sortable ? 'none' : undefined
            const cls = `${c.pinned ? 'mr-pin' : ''} ${alignCls(c)} ${c.className ?? ''}`.trim()
            return (
              <th key={c.key} scope="col" aria-label={c.sortable ? undefined : c.headerLabel} aria-sort={ariaSort} className={cls || undefined} style={c.width ? { minWidth: c.width } : undefined}>
                {c.sortable && onSortChange ? (
                  <SortButton dir={active ? sort!.dir : null} label={c.headerLabel ?? spokenSign(c.header)} onClick={() => toggle(c)}>
                    {c.header}
                  </SortButton>
                ) : (
                  <span className="mr-th-label">{c.header}</span>
                )}
              </th>
            )
          })}
        </tr>
      </thead>
      <tbody {...view.bodyProps}>
        {rows.length === 0 ? (
          <tr>
            <td className="mr-empty" colSpan={columns.length}>{empty}</td>
          </tr>
        ) : (
          view.parts.map((part) => {
            if (!('index' in part)) return <RowGap key={part.id} height={part.space} row={part.row} colSpan={columns.length} />
            const i = part.index
            const r = rows[i]
            return (
              <Fragment key={rowKey(r, i)}>
                <MemoRow draw={() => row(r, i, view.rowProps(i))} deps={[r, i, columns, view.rowProps(i)?.['aria-rowindex'], isHighlighted, onRowClick, rowClassName]} />
                {renderAfterRow?.(r, i)}
              </Fragment>
            )
          })
        )}
        {view.samples.map((i) => (
          <Fragment key={`sample-${rowKey(rows[i], i)}`}>
            <MemoRow draw={() => row(rows[i], i, { 'aria-hidden': true, 'data-gap': 'true', style: { visibility: 'collapse' } })} deps={[rows[i], i, columns]} />
          </Fragment>
        ))}
      </tbody>
    </PhoneTable>
  )
}
