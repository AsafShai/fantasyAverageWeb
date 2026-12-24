import type { ReactNode } from 'react'
import { Card, Heading } from '../ui'

/**
 * Accessible collapsible panel for long team-page sections.
 */
export function CollapsibleSection({
  title,
  subtitle,
  open,
  onOpenChange,
  children,
  id,
  className = '',
  contentClassName = '',
}: {
  title: string
  subtitle?: string
  open: boolean
  onOpenChange: (next: boolean) => void
  children: ReactNode
  id?: string
  className?: string
  /** Extra classes on the expandable body (e.g. drop padding when child is already padded). */
  contentClassName?: string
}) {
  return (
    <Card as="section" id={id} className={`overflow-hidden ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id ? `${id}-panel` : undefined}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-sunken/50 sm:px-6"
        onClick={() => onOpenChange(!open)}
      >
        <div className="min-w-0">
          <Heading size="card" className="sm:text-xl">{title}</Heading>
          {subtitle ? (
            <p className="mt-0.5 line-clamp-2 text-xs text-muted">{subtitle}</p>
          ) : null}
        </div>
        <span
          className="shrink-0 select-none text-lg leading-none text-faint"
          aria-hidden
        >
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open ? (
        <div
          id={id ? `${id}-panel` : undefined}
          className={`border-t border-line-soft ${contentClassName}`}
        >
          {children}
        </div>
      ) : null}
    </Card>
  )
}
