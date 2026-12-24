import type { ReactNode } from 'react'
import { cx } from '../../ui'

/** Small label over a number in the footer of a draft ranking row. */
export default function FooterStat({ label, sub, className = 'text-ink-3', children }: {
  label: string
  sub?: string | null
  /** Colour of the number. */
  className?: string
  children: ReactNode
}) {
  return (
    <div className="min-w-0 text-center">
      <div className="text-3xs uppercase tracking-wide text-faint leading-none">{label}</div>
      <div className={cx('mt-0.5 tabular-nums text-xs leading-tight', className)}>{children}</div>
      {sub ? <div className="text-3xs text-faint font-normal">#{sub}</div> : null}
    </div>
  )
}
