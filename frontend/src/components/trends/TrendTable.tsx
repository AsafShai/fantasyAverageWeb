import type { ReactNode } from 'react'
import { ariaSort, SortButton, Table } from '../../ui'
import InfoTip from '../InfoTip'
import type { TrendSort } from './useTrendSort'

/** The frame the Trends tables share: header in view, first column pinned, a chart in a row under the player. */

export const PINNED = 'sticky left-0 z-10 border-r border-line'
/** Columns a narrow window drops. */
export const WIDE_ONLY = 'hidden sm:table-cell'
const HEAD = 'text-3xs sm:text-xs tracking-wide'

export function TrendTable({ caption, children }: { caption: string; children: ReactNode }) {
  return <Table aria-label={caption} size="dense" tall className="w-full" boxClassName="rounded-lg">{children}</Table>
}

export function Th({ col, label, sort, className = '', title }: {
  col: string
  label: string
  sort: TrendSort
  className?: string
  title?: string
}) {
  const active = sort.col === col
  const dir = active ? (sort.asc ? 'asc' : 'desc') : null
  return (
    <th scope="col" aria-sort={ariaSort(dir)} className={`${HEAD} whitespace-nowrap ${active ? 'text-link' : 'text-muted hover:text-ink-3'} ${className}`}>
      <SortButton dir={dir} onClick={() => sort.toggle(col)} className="inline-flex items-center gap-1 cursor-pointer select-none">
        <span>{label}{active && <span aria-hidden="true">{sort.asc ? ' ▲' : ' ▼'}</span>}</span>
      </SortButton>
      {title && <InfoTip title={label} body={title} className="normal-case font-normal align-middle ml-0.5" />}
    </th>
  )
}

/** The pinned first column's header. */
export const PlayerTh = ({ sort }: { sort: TrendSort }) => <Th col="player" label="Player" sort={sort} className={`${PINNED} bg-sunken`} />

export const PlainTh = ({ label, title }: { label: string; title: string }) => <th scope="col" className={HEAD} title={title}>{label}</th>

export const OwnerTh = () => <PlainTh label="Owner" title="Fantasy owner, or FA if unrostered" />

export function ExpandRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr className="bg-well border-b border-line">
      <td colSpan={colSpan} className="p-0">
        {/* sticky-left so the chart stays on screen however far the table is scrolled */}
        <div className="sticky left-0 px-2 sm:px-4 py-3" style={{ width: 'min(100%, calc(100vw - 3.5rem))' }}>{children}</div>
      </td>
    </tr>
  )
}

// noneQualify: the backend returned nobody (its eligibility gates aren't met
// yet, typically early season), as opposed to the page's filters hiding rows.
export function EmptyRow({ colSpan, noneQualify, hint }: { colSpan: number; noneQualify: boolean; hint?: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="text-center text-faint py-8 px-4 text-sm">
        {noneQualify ? (
          <>
            No players qualify yet.
            {hint && <p className="mt-1">{hint}</p>}
          </>
        ) : 'No players match current filters.'}
      </td>
    </tr>
  )
}
