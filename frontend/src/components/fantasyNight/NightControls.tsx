import { useRef, useState } from 'react'
import { teamFilterLabel, toggleHiddenTeam, type NightTeamRef } from './fantasyNight'
import { Button, SelectButton, SwitchTrack, useClickAway, Checkbox } from '../../ui'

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

  useClickAway(wrapper, how => {
    setOpen(false)
    if (how === 'escape') button.current?.focus()
  }, { open })

  return (
    <div className="relative" ref={wrapper}>
      <SelectButton active={active}
        ref={button}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Fantasy teams: ${teamFilterLabel(options, hidden)}`}
        onClick={() => setOpen(value => !value)}
        className={`h-10 max-w-[16rem] gap-2 px-3 font-semibold shadow-sm ${active ? 'text-link-strong' : 'border-line text-ink-3'}`}
      >
        <span aria-hidden="true">👥</span>
        <span className="truncate">{teamFilterLabel(options, hidden)}</span>
        <svg className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </SelectButton>
      {open && (
        <div
          role="group"
          aria-label="Fantasy teams"
          className="absolute right-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-surface p-1 shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-line-soft px-2 pt-1 pb-1.5 text-xs">
            <Button
              variant="link"
              className="text-link-strong font-semibold disabled:text-faint disabled:no-underline disabled:opacity-100"
              disabled={!active}
              onClick={() => onChange([])}
            >
              Select all
            </Button>
            <Button
              variant="link"
              className="text-ink-4 font-semibold"
              onClick={() => onChange(options.map(option => option.key))}
            >
              Clear
            </Button>
          </div>
          <div className="max-h-80 overflow-y-auto py-1">
            {options.map(option => (
              <label
                key={option.key}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-ink-2 hover:bg-row-blue"
              >
                <Checkbox
                  className="h-4 w-4 accent-accent"
                  checked={!hidden.includes(option.key)}
                  onChange={() => onChange(toggleHiddenTeam(hidden, option.key))}
                />
                <span className="min-w-0 flex-1 truncate">{option.name}</span>
                {myTeamId != null && option.teamId === myTeamId && (
                  <span className="shrink-0 text-2xs font-semibold text-link-strong">My Team</span>
                )}
              </label>
            ))}
          </div>
        </div>
      )}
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
      className={`sticky z-30 -mx-1 rounded-xl border border-line-rose bg-overlay px-3 py-2 shadow-sm backdrop-blur-md ${className}`.trim()}
      data-testid="night-live-bar"
    >
      <div className="flex items-center gap-3">
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-bad-solid opacity-70 motion-reduce:animate-none" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-bad-solid" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-tight font-semibold text-ink">
            {liveGames} game{liveGames === 1 ? '' : 's'} live
          </p>
          <p className="text-xs leading-tight text-muted">{note}</p>
        </div>
        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-xs font-semibold text-ink-3">
          <span>Count live games</span>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label="Count live games"
            onClick={() => onChange(!on)}
            className="inline-flex rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <SwitchTrack on={on} className={on ? 'bg-bad-solid' : ''} />
          </button>
        </label>
      </div>
    </div>
  )
}

const LIST_HEAD_BUTTON =
  'rounded-md px-2 py-1 text-xs font-semibold text-link-strong hover:bg-row-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-focus'

/**
 * The team list's head: how many teams, and opening or closing them all.
 * "Open all" shows while any team is closed, "Close all" while any is open,
 * so a list with some of each offers both.
 */
export function NightListHead({ count, openCount, onAll }: { count: number; openCount: number; onAll: (open: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 px-1">
      <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted">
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
