import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { BottomSheet } from '../../mobile/ui/BottomSheet'
import { useMobileRedesign } from '../../mobile/flag'
import { CATEGORY_LABELS, type CategoryZBreakdown, type ScoreExplanation } from '../../utils/playerRankings'
import { orderCategories } from '../../utils/statOrder'
import { explainGameLine } from './slateValues'
import { signedZ } from './linesOfTheNightFormat'
import { PlayerHeadshot } from '../PlayerHeadshot'
import type { Player } from '../../types/api'

const HOVER_OPEN_MS = 180
const HOVER_CLOSE_MS = 120

export interface ZScoreSource {
  pool: Player[]
  categories: string[]
  reverseCategories: string[]
}

function zTone(z: number): string {
  if (z >= 0.5) return 'text-emerald-600 dark:text-emerald-400'
  if (z <= -0.5) return 'text-rose-600 dark:text-rose-400'
  return 'text-gray-700 dark:text-gray-200'
}

function countText(n: number): string {
  const rounded = Math.round(n * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

function pctText(n: number): string {
  return `${(n * 100).toFixed(1)}%`
}

function tileWash(z: number): string {
  if (z >= 0.5) return 'bg-emerald-50 dark:bg-emerald-950/40'
  if (z <= -0.5) return 'bg-rose-50 dark:bg-rose-950/40'
  return 'bg-gray-50 dark:bg-gray-700/50'
}

function tileStat(line: CategoryZBreakdown): { posted: string; league: string } {
  if (line.kind === 'percentage') {
    const slash = line.made != null && line.attempts != null
      ? `${Math.round(line.made)}-${Math.round(line.attempts)}`
      : ''
    const pct = pctText(line.playerValue)
    return { posted: slash ? `${pct} · ${slash}` : pct, league: `league avg ${pctText(line.poolMean)}` }
  }
  return { posted: countText(line.playerValue), league: `league avg ${countText(line.poolMean)}` }
}

export function ZBreakdownBody({ explanation, live, columns }: { explanation: ScoreExplanation; live: boolean; columns: 2 | 4 }) {
  const ordered = orderCategories(explanation.categories.map(line => line.category))
  const byCat = new Map(explanation.categories.map(line => [line.category, line]))
  const rows = ordered.map(cat => byCat.get(cat)).filter((line): line is CategoryZBreakdown => line != null)
  const scale = Math.max(1.5, ...rows.map(line => Math.abs(line.z)))
  return (
    <div>
      <p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400">
        {live ? 'So far tonight' : 'This game'} vs the league average · equal weights
      </p>
      <ul className={`mt-2 grid gap-1.5 ${columns === 4 ? 'grid-cols-4' : 'grid-cols-2'}`}>
        {rows.map(line => {
          const detail = tileStat(line)
          const reach = Math.min(50, (Math.abs(line.z) / scale) * 50)
          const label = CATEGORY_LABELS[line.category] ?? line.category
          return (
            <li key={line.category} className={`min-w-0 rounded-lg px-2 py-1.5 ${tileWash(line.z)}`}>
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[11px] font-semibold text-gray-700 dark:text-gray-200">{label}</span>
                <span className={`text-[11px] font-semibold tabular-nums ${zTone(line.z)}`}>{signedZ(line.z)}</span>
              </div>
              <p className="mt-0.5 truncate text-xs font-medium tabular-nums text-gray-900 dark:text-gray-100">{detail.posted}</p>
              <p className="truncate text-[11px] leading-tight text-gray-400" title="League average. A z of 0 matches this.">{detail.league}</p>
              <span className="relative mt-1 block h-1 overflow-hidden rounded-full bg-gray-200/80 dark:bg-gray-600/80" aria-hidden="true">
                <span
                  className={`absolute top-0 h-full rounded-full ${line.z >= 0 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                  style={line.z >= 0
                    ? { left: '50%', width: `${reach}%` }
                    : { right: '50%', width: `${reach}%` }}
                />
                <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-gray-400/80 dark:bg-gray-300/70" />
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function BreakdownHeading({ name, playerId, z, nameId, heading = false }: {
  name: string
  playerId?: string
  z: number
  nameId?: string
  heading?: boolean
}) {
  const Name = heading ? 'h2' : 'p'
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <PlayerHeadshot playerId={playerId} size={32} loading="eager" />
        <Name id={nameId} className="min-w-0 truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{name}</Name>
      </div>
      <p className={`shrink-0 text-base font-semibold tabular-nums ${zTone(z)}`}>{signedZ(z)}</p>
    </div>
  )
}

/** One game's z in a log. The season average has no single line, so it stays a plain number. */
export function GameLogZ({ z, name, playerId, stats, source }: {
  z: number | null | undefined
  name: string
  playerId?: string
  stats?: Record<string, number> | null
  source?: ZScoreSource
}) {
  if (z == null || !stats || !source) return <span className="text-gray-400">—</span>
  return <ZScoreButton z={z} name={name} playerId={playerId} stats={stats} source={source} />
}

function placePopover(anchor: HTMLElement, popover: HTMLElement) {
  const box = anchor.getBoundingClientRect()
  const width = popover.offsetWidth
  const height = popover.offsetHeight
  const margin = 8
  let left = box.left
  if (left + width > window.innerWidth - margin) left = window.innerWidth - width - margin
  if (left < margin) left = margin
  const below = box.bottom + margin
  const above = box.top - margin - height
  const top = below + height <= window.innerHeight - margin ? below
    : above >= margin ? above
    : Math.max(margin, window.innerHeight - height - margin)
  popover.style.left = `${left}px`
  popover.style.top = `${top}px`
}

/**
 * A number that opens its own breakdown. Desktop hover previews it and a click
 * pins it. A phone tap opens the same content in a bottom sheet.
 */
export function BreakdownButton({ title, ariaLabel, className, children, heading, body, testId, sheetOnPhone, previewOnHover = true }: {
  /** The sheet's accessible title. */
  title: string
  ariaLabel: string
  className: string
  children: ReactNode
  heading: (props: { nameId?: string; heading?: boolean }) => ReactNode
  /** Null when there is nothing to break down: the popover stays shut. */
  body: (mobile: boolean) => ReactNode
  testId?: string
  /** Override the shell default for layouts that use a sheet at the phone breakpoint. */
  sheetOnPhone?: boolean
  /** Turn off the hover preview for breakdowns that contain interactive controls. */
  previewOnHover?: boolean
}) {
  const redesignedPhone = useMobileRedesign()
  const mobile = sheetOnPhone ?? redesignedPhone
  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [sheet, setSheet] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const titleId = useId()
  const content = body(mobile)
  const canHover = () => previewOnHover && !mobile && window.matchMedia('(hover: hover) and (pointer: fine)').matches

  const clearTimers = () => {
    if (openTimer.current) clearTimeout(openTimer.current)
    if (closeTimer.current) clearTimeout(closeTimer.current)
    openTimer.current = null
    closeTimer.current = null
  }

  useEffect(() => () => clearTimers(), [])

  useLayoutEffect(() => {
    if (!open || !popoverRef.current || !buttonRef.current) return
    placePopover(buttonRef.current, popoverRef.current)
  })

  useLayoutEffect(() => {
    if (open && !previewOnHover) popoverRef.current?.focus({ preventScroll: true })
  }, [open, previewOnHover])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (!previewOnHover) buttonRef.current?.focus({ preventScroll: true })
      setPinned(false)
      setOpen(false)
    }
    const onPointer = (event: globalThis.MouseEvent) => {
      const target = event.target as Node
      if (buttonRef.current?.contains(target) || popoverRef.current?.contains(target)) return
      setPinned(false)
      setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [open, previewOnHover])

  const showSoon = () => {
    if (!canHover() || pinned) return
    if (closeTimer.current) clearTimeout(closeTimer.current)
    openTimer.current = setTimeout(() => setOpen(true), HOVER_OPEN_MS)
  }
  const hideSoon = () => {
    if (pinned || !canHover()) return
    if (openTimer.current) clearTimeout(openTimer.current)
    closeTimer.current = setTimeout(() => setOpen(false), HOVER_CLOSE_MS)
  }

  const onClick = (event: ReactMouseEvent) => {
    event.stopPropagation()
    event.preventDefault()
    if (mobile) {
      setSheet(current => !current)
      return
    }
    if (pinned) {
      if (!previewOnHover) buttonRef.current?.focus({ preventScroll: true })
      setPinned(false)
      setOpen(false)
      return
    }
    clearTimers()
    setPinned(true)
    setOpen(true)
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={onClick}
        onPointerEnter={showSoon}
        onPointerLeave={hideSoon}
        aria-expanded={mobile ? sheet : open}
        aria-haspopup="dialog"
        aria-label={ariaLabel}
        className={className}
        data-testid={testId}
      >
        {children}
      </button>
      {mobile && (
        <BottomSheet open={sheet} onClose={() => setSheet(false)} title={title} hideTitle>
          {heading({ heading: true })}
          {content}
        </BottomSheet>
      )}
      {!mobile && open && content && createPortal(
        <div
          ref={popoverRef}
          role="dialog"
          aria-labelledby={titleId}
          tabIndex={previewOnHover ? undefined : -1}
          onPointerEnter={() => { if (closeTimer.current) clearTimeout(closeTimer.current) }}
          onPointerLeave={hideSoon}
          className="fixed z-50 max-h-[calc(100dvh-1rem)] w-[34rem] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-gray-200 bg-white p-2.5 text-left shadow-xl dark:border-gray-700 dark:bg-gray-800"
        >
          <div className="mb-1">{heading({ nameId: titleId })}</div>
          {content}
        </div>,
        document.body,
      )}
    </>
  )
}

/** The box-score z number, opening the category breakdown of the line. */
export function ZScoreButton({ z, name, playerId, live = false, stats, source }: {
  z: number
  name: string
  playerId?: string
  live?: boolean
  stats: Record<string, number>
  source: ZScoreSource
}) {
  const explanation = explainGameLine(stats, source.pool, source.categories, source.reverseCategories)
  return (
    <BreakdownButton
      title={name}
      ariaLabel={`${name} z-score ${signedZ(z)}, show breakdown`}
      className={`cursor-pointer rounded px-0.5 tabular-nums underline decoration-dotted decoration-gray-300 underline-offset-2 hover:decoration-current focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${zTone(z)}`}
      heading={props => <BreakdownHeading name={name} playerId={playerId} z={z} {...props} />}
      body={mobile => explanation && <ZBreakdownBody explanation={explanation} live={live} columns={mobile ? 2 : 4} />}
    >
      {/* The colour sits on a span: the mobile shell's unlayered `.mr-root button { color: inherit }` beats Tailwind colours on the button itself. */}
      <span className={`${zTone(z)}${z >= 0.5 ? ' font-semibold' : ''}`}>{signedZ(z)}</span>
    </BreakdownButton>
  )
}
