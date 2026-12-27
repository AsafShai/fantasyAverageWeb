import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { BottomSheet } from '../../ui/BottomSheet'
import { useMobileRedesign } from '../../mobile/flag'
import { CATEGORY_LABELS, type CategoryZBreakdown, type ScoreExplanation } from '../../utils/playerRankings'
import { orderCategories } from '../../utils/statOrder'
import type { CategoryWeights } from '../../utils/categoryWeights'
import { explainGameLine } from './slateValues'
import { signedZ } from './linesOfTheNightFormat'
import { PlayerHeadshot } from '../PlayerHeadshot'
import type { Player } from '../../types/api'
import { ZBar } from '../ZBar'
import { Popover, useClickAway } from '../../ui'

const HOVER_OPEN_MS = 180
const HOVER_CLOSE_MS = 120

export interface ZScoreSource {
  pool: Player[]
  categories: string[]
  reverseCategories: string[]
  /** The site's category weights, when they are not even. */
  weights?: CategoryWeights
}

function zTone(z: number): string {
  if (z >= 0.5) return 'text-good'
  if (z <= -0.5) return 'text-bad'
  return 'text-ink-3'
}

function countText(n: number): string {
  const rounded = Math.round(n * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

function pctText(n: number): string {
  return `${(n * 100).toFixed(1)}%`
}

function tileWash(z: number): string {
  if (z >= 0.5) return 'bg-tint-emerald'
  if (z <= -0.5) return 'bg-tint-rose'
  return 'bg-sunken'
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

export function ZBreakdownBody({ explanation, live, columns, weights, about }: {
  explanation: ScoreExplanation
  live: boolean
  columns: 2 | 4
  weights?: Readonly<Record<string, number>>
  about?: string
}) {
  const ordered = orderCategories(explanation.categories.map(line => line.category))
  const byCat = new Map(explanation.categories.map(line => [line.category, line]))
  const rows = ordered.map(cat => byCat.get(cat)).filter((line): line is CategoryZBreakdown => line != null)
  const weighted = rows.some(line => (weights?.[line.category] ?? 1) !== 1)
  const scale = Math.max(1.5, ...rows.map(line => Math.abs(line.z)))
  return (
    <div>
      <p className="text-2xs leading-snug text-muted">
        {about ?? `${live ? 'So far tonight' : 'This game'} vs the league average · ${weighted ? 'your category weights' : 'equal weights'}`}
      </p>
      <ul className={`mt-2 grid gap-1.5 ${columns === 4 ? 'grid-cols-4' : 'grid-cols-2'}`}>
        {rows.map(line => {
          const detail = tileStat(line)
          const label = CATEGORY_LABELS[line.category] ?? line.category
          const weight = weights?.[line.category] ?? 1
          return (
            <li key={line.category} className={`min-w-0 rounded-lg px-2 py-1.5 ${tileWash(line.z)}`}>
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-2xs font-semibold text-ink-3">{label}</span>
                <span className={`text-2xs font-semibold tabular-nums ${zTone(line.z)}`}>{signedZ(line.z)}</span>
              </div>
              <p className="mt-0.5 truncate text-xs font-medium tabular-nums text-ink">{detail.posted}</p>
              <p className="truncate text-2xs leading-tight text-faint" title="League average. A z of 0 matches this.">{detail.league}</p>
              <ZBar z={line.z} scale={scale} />
              {weight !== 1 && (
                <p className="mt-1 text-3xs leading-tight text-muted">
                  {weight === 0 ? 'Punted · counts as 0' : `×${weight.toFixed(1)} → ${signedZ(line.z * weight)} weighted Z`}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function BreakdownHeading({ name, playerId, z, displayZ, nameId, heading = false }: {
  name: string
  playerId?: string
  z: number
  displayZ: string
  nameId?: string
  heading?: boolean
}) {
  const Name = heading ? 'h2' : 'p'
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        {playerId ? <PlayerHeadshot playerId={playerId} size={32} loading="eager" /> : null}
        <Name id={nameId} className="min-w-0 truncate text-sm font-semibold text-ink">{name}</Name>
      </div>
      <p className={`shrink-0 text-base font-semibold tabular-nums ${zTone(z)}`}>{displayZ}</p>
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
  if (z == null || !stats || !source) return <span className="text-faint">—</span>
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

  useClickAway([buttonRef, popoverRef], how => {
    if (how === 'escape' && !previewOnHover) buttonRef.current?.focus({ preventScroll: true })
    setPinned(false)
    setOpen(false)
  }, { open })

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
        <Popover
          ref={popoverRef}
          aria-labelledby={titleId}
          tabIndex={previewOnHover ? undefined : -1}
          onPointerEnter={() => { if (closeTimer.current) clearTimeout(closeTimer.current) }}
          onPointerLeave={hideSoon}
          className="fixed z-50 max-h-[calc(100dvh-1rem)] w-[34rem] max-w-[calc(100vw-1rem)] overflow-y-auto p-2.5"
        >
          <div className="mb-1">{heading({ nameId: titleId })}</div>
          {content}
        </Popover>,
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
  return <PlayerZBreakdownButton z={z} name={name} playerId={playerId} live={live}
    weights={source.weights}
    explanation={explainGameLine(stats, source.pool, source.categories, source.reverseCategories)} />
}

/** Reuse the box-score UI when the row already has the breakdown behind its Z. */
export function PlayerZBreakdownButton({ z, name, playerId, live = false, explanation, weights, sheetOnPhone, displayZ = signedZ(z), about, className }: {
  z: number
  name: string
  playerId?: string
  live?: boolean
  explanation: ScoreExplanation | null
  weights?: Readonly<Record<string, number>>
  sheetOnPhone?: boolean
  displayZ?: string
  about?: string
  className?: string
}) {
  const label = <span className={`${zTone(z)}${z >= 0.5 ? ' font-semibold' : ''}`}>{displayZ}</span>
  if (!explanation) return label
  return (
    <BreakdownButton
      title={name}
      ariaLabel={`${name} z-score ${displayZ}, show breakdown`}
      className={`cursor-pointer rounded px-0.5 tabular-nums underline decoration-dotted decoration-line-click underline-offset-2 hover:decoration-current focus:outline-none focus-visible:ring-2 focus-visible:ring-focus ${zTone(z)}${className ? ` ${className}` : ''}`}
      sheetOnPhone={sheetOnPhone}
      heading={props => <BreakdownHeading name={name} playerId={playerId} z={z} displayZ={displayZ} {...props} />}
      body={mobile => <ZBreakdownBody explanation={explanation} live={live} columns={mobile ? 2 : 4} weights={weights} about={about} />}
    >
      {/* The colour sits on a span: the mobile shell's unlayered `.mr-root button { color: inherit }` beats Tailwind colours on the button itself. */}
      {label}
    </BreakdownButton>
  )
}
