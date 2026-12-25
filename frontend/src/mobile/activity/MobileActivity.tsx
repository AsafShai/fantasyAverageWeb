import type { ReactNode } from 'react'
import { Chip, ChipRow } from '../../ui'

interface Props<T extends string> {
  tabs: readonly T[]
  labels: Record<T, string>
  tab: T
  onTabChange: (tab: T) => void
  /** Pending trades waiting on ESPN, shown as a count on that tab. */
  pendingTab: T
  pendingCount: number
  /** After the title. */
  mark?: ReactNode
  children: ReactNode
}

/**
 * Phone League Activity (step 5): title, the five views as a chip row (still
 * `?tab=` in the URL), then the view. The Activity view is MobileActivityFeed;
 * the trade views are the same components as desktop, which already stack on a phone.
 */
export default function MobileActivity<T extends string>({ tabs, labels, tab, onTabChange, pendingTab, pendingCount, mark, children }: Props<T>) {
  return (
    <div className="mr-root mr-page">
      <div className="mr-page-head">
        <div className="flex items-center gap-2">
          <h1 className="mr-h1">League Activity</h1>
          {mark}
        </div>
        <span className="mr-meta">
          Follow roster moves, pending trades, and how completed deals worked out.
        </span>
      </div>
      <ChipRow label="League activity views" className="-mx-3 flex-none! px-3">
        {tabs.map((t) => (
          <Chip
            key={t}
            selected={t === tab}
            onClick={() => onTabChange(t)}
            aria-label={t === pendingTab && pendingCount > 0 ? `${labels[t]} (${pendingCount})` : labels[t]}
          >
            {labels[t]}
            {t === pendingTab && pendingCount > 0 && (
              <span aria-hidden="true" className="mr-num ml-1.5 rounded-full bg-(--mr-pill-quest-bg) px-1.5 text-2xs font-bold text-(--mr-pill-quest-fg)">
                {pendingCount}
              </span>
            )}
          </Chip>
        ))}
      </ChipRow>
      <div className="flex min-w-0 flex-col gap-3">{children}</div>
    </div>
  )
}
