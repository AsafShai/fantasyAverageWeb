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

/**
 * Shown only while games are live: whether the night counts them. Off, only
 * finished games count, so no team is measured on half a game. It sticks under
 * the site header, so the choice stays in reach down the whole list.
 */
export function NightLiveBar({ liveGames, stillPlaying, on, onChange, className = '' }: {
  liveGames: number
  /** Rostered players on the floor in those games. */
  stillPlaying: number
  on: boolean
  onChange: (next: boolean) => void
  className?: string
}) {
  const players = `${stillPlaying} rostered player${stillPlaying === 1 ? '' : 's'}`
  const note = on
    ? `Counting ${players} mid-game · numbers will move`
    : stillPlaying > 0 ? `Only finished games count · ${players} still playing` : 'Only finished games count'
  return (
    <div
      className={`sticky z-30 -mx-1 rounded-xl border border-rose-200/80 bg-white/90 px-3 py-2 shadow-sm backdrop-blur-md dark:border-rose-900/60 dark:bg-gray-900/85 ${className}`.trim()}
      data-testid="night-live-bar"
    >
      <div className="flex items-center gap-3">
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-70 motion-reduce:animate-none" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-tight font-semibold text-gray-900 dark:text-gray-50">
            {liveGames} game{liveGames === 1 ? '' : 's'} live
          </p>
          <p className="text-xs leading-tight text-gray-500 dark:text-gray-400">{note}</p>
        </div>
        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-200">
          <span>Count live games</span>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label="Count live games"
            onClick={() => onChange(!on)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${on ? 'bg-rose-500' : 'bg-gray-300 dark:bg-gray-600'}`}
          >
            <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
          </button>
        </label>
      </div>
    </div>
  )
}

const LIST_HEAD_BUTTON =
  'rounded-md px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 dark:text-blue-300 dark:hover:bg-gray-800'

/**
 * The team list's head: how many teams, and opening or closing them all.
 * "Open all" shows while any team is closed, "Close all" while any is open,
 * so a list with some of each offers both.
 */
export function NightListHead({ count, openCount, onAll }: { count: number; openCount: number; onAll: (open: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 px-1">
      <p className="text-xs font-semibold uppercase tracking-[0.06em] text-gray-500 dark:text-gray-400">
        {count} team{count === 1 ? '' : 's'} · open a team for its players
      </p>
      <div className="flex shrink-0 items-center gap-1">
        {openCount < count && (
          <button type="button" onClick={() => onAll(true)} className={LIST_HEAD_BUTTON}>
            Open all
          </button>
        )}
        {openCount > 0 && (
          <button type="button" onClick={() => onAll(false)} className={LIST_HEAD_BUTTON}>
            Close all
          </button>
        )}
      </div>
    </div>
  )
}
