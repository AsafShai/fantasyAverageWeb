import { SortHeader } from '../../ui'
import type { SortDirection } from '../../hooks/useSort'

interface SortableHeaderCellProps {
  label: string
  /** Full words for a short or symbol label. */
  spoken?: string
  active: boolean
  direction: SortDirection
  align?: 'left' | 'right'
  onSort: () => void
  className?: string
}

export default function SortableHeaderCell({
  label,
  spoken,
  active,
  direction,
  align = 'left',
  onSort,
  className = '',
}: SortableHeaderCellProps) {
  return (
    <SortHeader
      active={active}
      dir={direction}
      label={spoken}
      onSort={onSort}
      mark={{ up: '▲', down: '▼', className: 'text-5xs leading-none' }}
      className={`bg-surface px-1.5 pb-1.5 text-3xs font-bold uppercase tracking-wider text-faint sm:px-2 ${
        align === 'right' ? 'text-right' : 'text-left'
      } ${className}`}
      buttonClassName={`hover:text-ink-4 ${active ? 'text-ink-3' : ''}`}
    >
      {label}
    </SortHeader>
  )
}
