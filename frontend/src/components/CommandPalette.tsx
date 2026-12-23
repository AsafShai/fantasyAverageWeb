import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router'
import { useGlobalSearch, highlightMatch } from '../hooks/useGlobalSearch'
import type { SearchResult } from '../hooks/useGlobalSearch'
import { injuryBadgeTitle } from '../utils/injuryBadges'
import { nextGameText } from '../utils/nextGame'
import type { NextGame } from '../types/api'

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
  fa: 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-200',
}

/** Same colors as the Injuries page: Out red · Doubtful orange ·
 *  Questionable yellow · Probable blue · Available green. */
const injuryClasses: Record<string, string> = {
  Out: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
  Suspended: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
  Doubtful: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200',
  'Day-To-Day': 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200',
  Questionable: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200',
  Probable: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  Available: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
}
const injuryFallbackClass = 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'

function HighlightedText({ text, query }: { text: string; query: string }) {
  const hl = highlightMatch(text, query)
  if (!hl) return <>{text}</>
  return (
    <>
      {hl.before}
      <span className="bg-yellow-200 dark:bg-yellow-700/60 rounded-sm">{hl.match}</span>
      {hl.after}
    </>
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
      className={`h-8 w-8 shrink-0 overflow-hidden ${headshot ? 'rounded-full border border-gray-200 bg-gray-100 dark:border-gray-600 dark:bg-gray-700' : ''}`}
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
    <span className="shrink-0 text-right text-xs leading-snug text-gray-600 dark:text-gray-400" title="Next game">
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
  const previouslyFocused = useRef<HTMLElement | null>(null)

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

  useEffect(() => {
    if (isOpen) {
      previouslyFocused.current = document.activeElement as HTMLElement | null
      requestAnimationFrame(() => inputRef.current?.focus())
    } else {
      previouslyFocused.current?.focus()
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelected((s) => Math.min(s + 1, flatResults.length - 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelected((s) => Math.max(s - 1, 0))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const result = flatResults[selected]
        if (result?.path) go(result.path)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, flatResults, selected, onClose, go])

  if (!isOpen) return null

  const handleSelect = (result: SearchResult) => {
    if (!result.path) return
    go(result.path)
  }

  let rowIndex = -1

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center md:pt-16" onClick={onClose}>
      <div className="absolute inset-0 bg-slate-900/40" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        onClick={(e) => e.stopPropagation()}
        className="relative flex h-full w-full flex-col overflow-hidden bg-white dark:bg-gray-900 md:h-auto md:max-h-[80vh] md:w-[520px] md:rounded-xl md:border md:border-gray-200 md:shadow-2xl md:dark:border-gray-700"
      >
        <div className="flex items-center gap-2 border-b border-gray-200 dark:border-gray-700 px-3 py-3">
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0 text-gray-400 dark:text-gray-500">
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
            placeholder="Search players, teams, pages…"
            autoComplete="off"
            className="flex-1 bg-transparent text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-gray-300 px-1.5 py-0.5 text-[10px] text-gray-400 dark:border-gray-600 dark:text-gray-500"
          >
            esc
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-1 md:max-h-[300px] md:flex-none">
          {flatResults.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">
              {query ? `No matches for "${query}"` : 'Start typing to search'}
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.group}>
                <div className="px-2 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500">
                  {group.group}
                </div>
                {group.items.map((result) => {
                  rowIndex += 1
                  const isSelected = rowIndex === selected
                  return (
                    <div
                      key={result.key}
                      onMouseEnter={() => setSelected(rowIndex)}
                      onClick={() => handleSelect(result)}
                      className={`flex min-h-[44px] items-center gap-2 rounded-md px-2 py-2 md:min-h-0 ${
                        result.path ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
                      } ${isSelected ? 'bg-blue-50 dark:bg-blue-900/40' : ''}`}
                    >
                      <ResultImage result={result} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
                          <HighlightedText text={result.title} query={query} />
                        </div>
                        <div className="truncate text-xs text-gray-500 dark:text-gray-400">{result.subtitle}</div>
                      </div>
                      {result.injury && (
                        <span
                          title={injuryBadgeTitle(result.injury)}
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${injuryClasses[result.injury.status] ?? injuryFallbackClass}`}
                        >
                          {result.injury.status}
                        </span>
                      )}
                      {result.badge && (
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${badgeClasses[result.badge.tone]}`}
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

        <div className="hidden gap-3 border-t border-gray-200 px-3 py-2 text-[10px] text-gray-400 dark:border-gray-700 dark:text-gray-500 md:flex">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>esc close</span>
        </div>
      </div>
    </div>
  )
}

export default CommandPalette
