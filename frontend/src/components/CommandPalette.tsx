import { useState, useId, useRef, useMemo, useCallback, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import { useGlobalSearch, highlightMatch } from '../hooks/useGlobalSearch'
import type { SearchResult } from '../hooks/useGlobalSearch'
import { injuryBadgeTitle, isEspnReturnStatus } from '../utils/injuryBadges'
import { EspnReturnTip } from './EspnReturnTip'
import { nextGameText } from '../utils/nextGame'
import type { NextGame } from '../types/api'
import { Button, Dialog, useAnnounce } from '../ui'

interface CommandPaletteProps {
  isOpen: boolean
  onClose: () => void
  /**
   * Go to a picked result. Default: close, then navigate. The phone shell
   * passes its own so the result replaces the palette's history entry (back
   * then returns to the page the search was opened from).
   */
  onNavigate?: (path: string) => void
}

const badgeClasses: Record<'fa', string> = {
  fa: 'bg-chip-green text-success-strong',
}

/** Same colors as the Injuries page: Out red · Doubtful orange ·
 *  Questionable yellow · Probable blue · Available green. */
const injuryClasses: Record<string, string> = {
  Out: 'bg-chip-red text-on-chip-red',
  Suspended: 'bg-chip-red text-on-chip-red',
  Doubtful: 'bg-chip-orange text-on-chip-orange',
  'Day-To-Day': 'bg-chip-orange text-on-chip-orange',
  Questionable: 'bg-chip-yellow text-on-chip-yellow',
  Probable: 'bg-chip-blue text-on-chip-blue',
  Available: 'bg-chip-green text-on-chip-green',
}
const injuryFallbackClass = 'bg-sunken-2 text-ink-3'

function HighlightedText({ text, query }: { text: string; query: string }) {
  const hl = highlightMatch(text, query)
  if (!hl) return <>{text}</>
  return (
    <>
      {hl.before}
      <span className="bg-highlight rounded-sm">{hl.match}</span>
      {hl.after}
    </>
  )
}

function SearchInjury({ injury }: { injury: NonNullable<SearchResult['injury']> }) {
  const mark = (
    <span
      title={isEspnReturnStatus(injury.status, injury.source) ? undefined : injuryBadgeTitle(injury)}
      className={`shrink-0 rounded-full px-1.5 py-0.5 text-4xs font-bold uppercase tracking-wide ${injuryClasses[injury.status] ?? injuryFallbackClass}`}
    >
      {injury.status}
    </span>
  )
  if (!isEspnReturnStatus(injury.status, injury.source)) return mark
  return (
    <EspnReturnTip status={injury.status} source="espn" returnDate={injury.return_date} player={injury.player} team={injury.team}>
      {mark}
    </EspnReturnTip>
  )
}

/** Headshot or logo for a result, falling back to its icon when there is none or it fails to load. */
function ResultImage({ result }: { result: SearchResult }) {
  const [failed, setFailed] = useState<string | null>(null)
  const image = result.image
  if (!image || failed === image.src) {
    return <span className="flex h-8 w-8 shrink-0 items-center justify-center text-sm" aria-hidden="true">{result.icon}</span>
  }
  const headshot = image.kind === 'headshot'
  return (
    <span
      aria-hidden="true"
      className={`h-8 w-8 shrink-0 overflow-hidden ${headshot ? 'rounded-full border border-line bg-sunken-2' : ''}`}
    >
      <img
        src={image.src}
        alt=""
        width={32}
        height={32}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(image.src)}
        className={`h-full w-full ${headshot ? 'object-cover object-top' : 'object-contain'}`}
      />
    </span>
  )
}

/** Text only: the whole row opens the player. */
function NextGameNote({ game }: { game: NextGame }) {
  const { when, time } = nextGameText(game)
  return (
    <span className="shrink-0 text-right text-xs leading-snug text-ink-4" title="Next game">
      <span className="block">{when}</span>
      {time && <span className="block">{time}</span>}
    </span>
  )
}

/**
 * One overlay for both desktop (centered, Ctrl/Cmd+K) and mobile (full-screen,
 * opened from the navbar search icon). Layout.tsx owns the open/close state
 * and the global Ctrl/Cmd+K listener so both nav variants can trigger it.
 */
const CommandPalette = ({ isOpen, onClose, onNavigate }: CommandPaletteProps) => {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const optionId = (index: number) => `${listId}-${index}`

  const { groups } = useGlobalSearch(query)
  const go = useCallback(
    (path: string) => {
      if (onNavigate) return onNavigate(path)
      onClose()
      navigate(path)
    },
    [onNavigate, onClose, navigate],
  )
  const flatResults = useMemo(() => groups.flatMap((g) => g.items), [groups])

  // Each open starts from an empty search. Reset while rendering (not in an
  // effect) so the reopened palette never paints the previous query first.
  const [wasOpen, setWasOpen] = useState(isOpen)
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    if (isOpen) {
      setQuery('')
      setSelected(0)
    }
  }

  // The count, once typing stops; the rows themselves are read as the arrows reach them.
  useAnnounce(isOpen && query ? `${flatResults.length} ${flatResults.length === 1 ? 'result' : 'results'}` : null)

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = e.key === 'ArrowDown' ? Math.min(selected + 1, flatResults.length - 1) : Math.max(selected - 1, 0)
      setSelected(next)
      document.getElementById(optionId(next))?.scrollIntoView?.({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const result = flatResults[selected]
      if (result?.path) go(result.path)
    }
  }

  if (!isOpen) return null

  const handleSelect = (result: SearchResult) => {
    if (!result.path) return
    go(result.path)
  }

  let rowIndex = -1

  return (
    <Dialog onClose={onClose} label="Search" look="page" initialFocus={inputRef} layerClassName="z-[100]">
        <div className="flex items-center gap-2 border-b border-line px-3 py-3">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0 text-faint">
            <circle cx="9" cy="9" r="6.5" stroke="currentColor" strokeWidth="1.6" />
            <path d="M14 14L18 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelected(0)
            }}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-label="Search players, teams, pages"
            aria-autocomplete="list"
            aria-expanded={flatResults.length > 0}
            aria-controls={flatResults.length > 0 ? listId : undefined}
            aria-activedescendant={flatResults.length > 0 ? optionId(selected) : undefined}
            placeholder="Search players, teams, pages…"
            autoComplete="off"
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-faint outline-none"
          />
          <Button size="bare"
            onClick={onClose}
            aria-label="Close search (esc)"
            className="rounded px-1.5 py-0.5 text-3xs text-faint"
          >
            esc
          </Button>
        </div>

        <div
          id={listId}
          role={flatResults.length > 0 ? 'listbox' : undefined}
          aria-label={flatResults.length > 0 ? 'Search results' : undefined}
          className="flex-1 overflow-y-auto p-1 md:max-h-[300px] md:flex-none"
        >
          {flatResults.length === 0 ? (
            <div className="py-10 text-center text-sm text-faint">
              {query ? `No matches for "${query}"` : 'Start typing to search'}
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.group} role="group" aria-label={group.group}>
                <div aria-hidden="true" className="px-2 pt-2 pb-1 text-3xs font-bold uppercase tracking-wide text-faint">
                  {group.group}
                </div>
                {group.items.map((result) => {
                  rowIndex += 1
                  const isSelected = rowIndex === selected
                  return (
                    <div
                      key={result.key}
                      id={optionId(rowIndex)}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={!result.path || undefined}
                      onMouseEnter={() => setSelected(rowIndex)}
                      onClick={() => handleSelect(result)}
                      className={`flex min-h-[44px] items-center gap-2 rounded-md px-2 py-2 md:min-h-0 ${
                        result.path ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
                      } ${isSelected ? 'bg-tint-blue' : ''}`}
                    >
                      <ResultImage result={result} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-ink">
                          <HighlightedText text={result.title} query={query} />
                        </div>
                        <div className="truncate text-xs text-muted">{result.subtitle}</div>
                      </div>
                      {result.injury && <SearchInjury injury={result.injury} />}
                      {result.badge && (
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-4xs font-bold uppercase tracking-wide ${badgeClasses[result.badge.tone]}`}
                        >
                          {result.badge.label}
                        </span>
                      )}
                      {result.nextGame && <NextGameNote game={result.nextGame} />}
                    </div>
                  )
                })}
              </div>
            ))
          )}
        </div>

        <div aria-hidden="true" className="hidden gap-3 border-t border-line px-3 py-2 text-3xs text-faint md:flex">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>esc close</span>
        </div>
    </Dialog>
  )
}

export default CommandPalette
