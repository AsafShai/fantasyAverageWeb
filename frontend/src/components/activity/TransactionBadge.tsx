import type { MoveKind } from '../../types/activity'

const BADGES = {
  add: { label: 'Add', path: 'M8 3v10M3 8h10' },
  waiver: { label: 'Waiver claim', path: 'M8 2v3m0 6v3m6-6h-3M5 8H2m8.1-2.1L8 4 5.9 5.9 4 8l1.9 2.1L8 12l2.1-1.9L12 8z' },
  drop: { label: 'Drop', path: 'M3 8h10' },
  trade_drop: { label: 'Trade-related drop', path: 'M3 4h10M8 4v9m-3-3 3 3 3-3' },
  trade: { label: 'Trade', path: 'M2 5h11m-3-3 3 3-3 3M14 11H3m3-3-3 3 3 3' },
  pending: { label: 'Pending trade', path: 'M8 4.5V8l2 1.5M14 8a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z' },
} satisfies Record<MoveKind | 'pending', { label: string; path: string }>

export default function TransactionBadge({ kind }: { kind: keyof typeof BADGES }) {
  const { label, path } = BADGES[kind]
  return (
    <span className="la-badge" data-kind={kind}>
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d={path} />
      </svg>
      {label}
    </span>
  )
}
