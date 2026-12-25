import type { ReactNode } from 'react'
import { cx } from './cx'
import { useLoadingSpoken } from './useLoadingSpoken'

/** A grey shape standing in for something that is loading. Size it with classes: `h-4 w-32`. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cx('ui-skeleton', className)} />
}

/** Rows of a list or table: `row` sizes and lines each one (its height, its border). */
export function SkeletonRows({ count, row = 'h-10', className }: { count: number; row?: string; className?: string }) {
  return (
    <div aria-hidden="true" className={className}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={cx('flex items-center gap-4', row)}>
          <Skeleton className="h-3.5 w-1/3 max-w-44" />
          <Skeleton className="ml-auto h-3.5 w-1/4 max-w-32" />
        </div>
      ))}
    </div>
  )
}

/** Wraps placeholders and tells screen readers the content is on its way. */
export function Loading({ className, children }: { className?: string; children: ReactNode }) {
  useLoadingSpoken()
  return (
    <div aria-busy="true" className={className}>
      <span className="sr-only">Loading…</span>
      {children}
    </div>
  )
}
