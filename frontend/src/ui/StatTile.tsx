import type { ReactNode } from 'react'
import { cx } from './cx'

/** Small grey box: a label over a number, with an optional line below. */
export function StatTile({ label, value, sub, className }: {
  label: string
  value: ReactNode
  sub?: ReactNode
  /** Goes on the number, e.g. a colour. */
  className?: string
}) {
  return (
    <div className="ui-tile">
      <div className="ui-tile-label">{label}</div>
      <div className={cx('ui-tile-value', className)}>{value}</div>
      {sub != null && sub !== '' && <div className="text-3xs text-faint">{sub}</div>}
    </div>
  )
}
