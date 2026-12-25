import { tabKeys } from '../../ui'

export type FantasyNightView = 'team' | 'players'

const TABS = [
  { view: 'team', label: 'By fantasy team' },
  { view: 'players', label: 'By players' },
] as const

export function FantasyNightViewTabs({ id, view, onChange }: {
  id: string
  view: FantasyNightView
  onChange: (view: FantasyNightView) => void
}) {
  return (
    <div role="tablist" onKeyDown={tabKeys} aria-label="Fantasy Night view" className="flex w-full shrink-0 gap-1 border-b border-line sm:w-fit">
      {TABS.map(({ view: option, label }) => {
        const selected = view === option
        return (
          <button
            key={option}
            id={`${id}-tab-${option}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${id}-panel-${option}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option)}
            className={`-mb-px flex min-h-11 flex-1 items-center justify-center gap-2 rounded-t-lg border-b-2 px-2.5 text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus sm:flex-none sm:px-4 sm:text-sm ${
              selected
                ? 'border-link bg-selected text-link-strong'
                : 'border-transparent text-muted hover:bg-sunken-2/70 hover:text-ink'
            }`}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0">
              {option === 'team'
                ? <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" />
                : <path d="M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10" />}
            </svg>
            {label}
          </button>
        )
      })}
    </div>
  )
}
