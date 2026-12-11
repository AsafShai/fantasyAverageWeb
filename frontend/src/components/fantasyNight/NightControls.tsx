import { useEffect, useRef, useState } from 'react'
import { teamFilterLabel, toggleHiddenTeam, type NightTeamRef } from './fantasyNight'

interface TeamFilterMenuProps {
  options: NightTeamRef[]
  hidden: string[]
  onChange: (hidden: string[]) => void
  myTeamId: number | null
}

/** Fantasy team multi-select: every team ticked by default. */
export function TeamFilterMenu({ options, hidden, onChange, myTeamId }: TeamFilterMenuProps) {
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const active = options.some(option => hidden.includes(option.key))

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (wrapper.current && !wrapper.current.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="relative" ref={wrapper}>
      <button
        ref={button}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Fantasy teams: ${teamFilterLabel(options, hidden)}`}
        onClick={() => setOpen(value => !value)}
        className={`inline-flex h-10 max-w-[16rem] items-center gap-2 rounded-lg border bg-white px-3 text-sm font-semibold shadow-sm hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 dark:bg-gray-900 dark:hover:bg-gray-800 ${
          active
            ? 'border-blue-400 text-blue-700 dark:border-blue-500 dark:text-blue-300'
            : 'border-gray-200 text-gray-700 dark:border-gray-700 dark:text-gray-200'
        }`}
      >
        <span aria-hidden="true">👥</span>
        <span className="truncate">{teamFilterLabel(options, hidden)}</span>
        <svg className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div
          role="group"
          aria-label="Fantasy teams"
          className="absolute right-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-900"
        >
          <div className="flex items-center justify-between border-b border-gray-100 px-2 pt-1 pb-1.5 text-xs dark:border-gray-800">
            <button
              type="button"
              className="font-semibold text-blue-700 hover:underline disabled:text-gray-400 disabled:no-underline dark:text-blue-300"
              disabled={!active}
              onClick={() => onChange([])}
            >
              Select all
            </button>
            <button
              type="button"
              className="font-semibold text-gray-600 hover:underline dark:text-gray-300"
              onClick={() => onChange(options.map(option => option.key))}
            >
              Clear
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto py-1">
            {options.map(option => (
              <label
                key={option.key}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-gray-800 hover:bg-blue-50 dark:text-gray-100 dark:hover:bg-gray-800"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-blue-600"
                  checked={!hidden.includes(option.key)}
                  onChange={() => onChange(toggleHiddenTeam(hidden, option.key))}
                />
                <span className="min-w-0 flex-1 truncate">{option.name}</span>
                {myTeamId != null && option.teamId === myTeamId && (
                  <span className="shrink-0 text-[11px] font-semibold text-blue-700 dark:text-blue-300">My Team</span>
                )}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** All players / Starters only: the second hides every bench tile. */
export function StartersOnlySwitch({ on, onChange }: { on: boolean; onChange: (next: boolean) => void }) {
  const idle = 'rounded-full px-3 py-1.5 text-sm font-semibold text-gray-500 transition-colors hover:text-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 dark:text-gray-400 dark:hover:text-gray-100'
  const picked = 'rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-gray-900 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 dark:bg-gray-700 dark:text-white'
  return (
    <div
      role="group"
      aria-label="Players shown"
      className="inline-flex w-fit max-w-full rounded-full bg-gray-100 p-1 ring-1 ring-gray-200 dark:bg-gray-800/80 dark:ring-gray-700"
    >
      <button type="button" aria-pressed={!on} onClick={() => onChange(false)} className={!on ? picked : idle}>
        All players
      </button>
      <button type="button" aria-pressed={on} onClick={() => onChange(true)} className={on ? picked : idle}>
        Starters only
      </button>
    </div>
  )
}
