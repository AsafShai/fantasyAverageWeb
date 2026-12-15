import { useEffect, useId, useMemo, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import type { BoxTeamBox, GameBoxScore } from '../../types/boxScore'
import { useIsDarkTheme } from '../../hooks/useIsDarkTheme'
import { MOBILE_QUERY, useMobileRedesign } from '../../mobile/flag'
import { ON_COURT_DOT_CLASS, ON_COURT_MARK_TEXT_CLASS } from './fantasyLineupMark'
import {
  buildRotation,
  clockLabel,
  mmss,
  overlapSeconds,
  periodEnd,
  periodLength,
  periodAt,
  periodName,
  periodStart,
  rangeLabel,
  seconds,
  spanPlusMinus,
  together,
  totalPlusMinus,
  type PlayerRotation,
  type Rotation,
  type Side,
  type Span,
  type TeamRotation,
} from './rotation'
import {
  buildFouls,
  callAfter,
  callTitle,
  callWhat,
  ejection,
  groupMarks,
  markText,
  markWidth,
  numbersMatch,
  technicals,
  type FoulEvent,
  type MarkGroup,
  type TeamFouls,
} from './fouls'

const OPEN_KEY = 'fw:box-rotation-open'

function readOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1'
  } catch {
    return false
  }
}

function writeOpen(open: boolean) {
  try {
    if (open) localStorage.setItem(OPEN_KEY, '1')
    else localStorage.removeItem(OPEN_KEY)
  } catch {
    // storage blocked: the card just starts collapsed next time
  }
}

const FOULS_KEY = 'fw:box-rotation-fouls'

/** Fouls on the timeline: on unless turned off. */
function readFouls(): boolean {
  try {
    return localStorage.getItem(FOULS_KEY) !== '0'
  } catch {
    return true
  }
}

function writeFouls(on: boolean) {
  try {
    if (on) localStorage.removeItem(FOULS_KEY)
    else localStorage.setItem(FOULS_KEY, '0')
  } catch {
    // storage blocked: fouls show again next time
  }
}

/** Rendered width of a track, for telling markers apart. `fallback` until measured. */
function useTrackWidth(fallback: number): [(el: HTMLDivElement | null) => void, number] {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(entries => {
      for (const entry of entries) if (entry.contentRect.width > 0) setWidth(entry.contentRect.width)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  return [setEl, width > 0 ? width : fallback]
}

function subscribeWidth(cb: () => void) {
  const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(MOBILE_QUERY) : null
  mq?.addEventListener?.('change', cb)
  return () => mq?.removeEventListener?.('change', cb)
}

/** Phone layout below `md`, whatever the redesign flag says. */
function usePhoneLayout(): boolean {
  const redesign = useMobileRedesign()
  const narrow = useSyncExternalStore(
    subscribeWidth,
    () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  )
  return redesign || narrow
}

// ── colors ──

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function rgbHex(rgb: number[]): string {
  return `#${rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`
}

function luminance(hex: string): number {
  const weights = [0.2126, 0.7152, 0.0722]
  return hexRgb(hex).reduce((sum, v, i) => {
    const c = v / 255
    return sum + weights[i] * (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
  }, 0)
}

function mix(hex: string, to: string, t: number): string {
  const a = hexRgb(hex)
  const b = hexRgb(to)
  return rgbHex(a.map((v, i) => v + (b[i] - v) * t))
}

/** Team color, lifted on dark backgrounds and deepened on light ones when it would vanish. */
function barColor(hex: string, dark: boolean): string {
  const l = luminance(hex)
  if (dark && l < 0.12) return mix(hex, '#ffffff', 0.4)
  if (!dark && l > 0.55) return mix(hex, '#000000', 0.35)
  return hex
}

interface Palette {
  bar: string
  solo: string
  dim: string
  ink: string
  track: string
  together: string
  togetherInk: string
  hatch: string
}

function palette(teamColor: string, dark: boolean): Palette {
  const base = /^[0-9A-Fa-f]{6}$/.test(teamColor) ? `#${teamColor}` : '#6B7280'
  const bar = barColor(base, dark)
  const track = dark ? '#1F2937' : '#F3F4F6'
  return {
    bar,
    solo: mix(bar, track, 0.55),
    dim: mix(bar, track, 0.75),
    ink: luminance(bar) > 0.35 ? '#111827' : '#FFFFFF',
    track,
    together: dark ? '#34D399' : '#047857',
    togetherInk: dark ? '#052E16' : '#FFFFFF',
    hatch: dark ? 'rgba(154,164,181,0.16)' : 'rgba(91,100,116,0.22)',
  }
}

// ── foul markers ──

interface Tone {
  bg: string
  fg: string
  bd: string
  /** Technicals and ejections are squares; fouls are round. */
  square: boolean
  /** Text color for the call's title. */
  text: string
}

const TONES: Record<'light' | 'dark', Record<'foul' | 'four' | 'five' | 'six' | 'tech' | 'eject', Tone>> = {
  light: {
    foul: { bg: '#FFFFFF', fg: '#111827', bd: '#4B5563', square: false, text: '#111827' },
    four: { bg: '#FDE68A', fg: '#78350F', bd: '#B45309', square: false, text: '#B45309' },
    five: { bg: '#C2410C', fg: '#FFFFFF', bd: '#9A3412', square: false, text: '#C2410C' },
    six: { bg: '#991B1B', fg: '#FFFFFF', bd: '#7F1D1D', square: false, text: '#991B1B' },
    tech: { bg: '#4B5563', fg: '#FFFFFF', bd: '#374151', square: true, text: '#374151' },
    eject: { bg: '#991B1B', fg: '#FFFFFF', bd: '#7F1D1D', square: true, text: '#991B1B' },
  },
  dark: {
    foul: { bg: '#F3F4F6', fg: '#111827', bd: '#9CA3AF', square: false, text: '#F3F4F6' },
    four: { bg: '#FCD34D', fg: '#451A03', bd: '#F59E0B', square: false, text: '#FCD34D' },
    five: { bg: '#FB923C', fg: '#431407', bd: '#F97316', square: false, text: '#FB923C' },
    six: { bg: '#F87171', fg: '#450A0A', bd: '#EF4444', square: false, text: '#F87171' },
    tech: { bg: '#9CA3AF', fg: '#111827', bd: '#D1D5DB', square: true, text: '#D1D5DB' },
    eject: { bg: '#F87171', fg: '#450A0A', bd: '#EF4444', square: true, text: '#F87171' },
  },
}

/** One color per marker: an ejection wins, then the highest foul number, then technical. */
function toneFor(group: readonly FoulEvent[], numbered: boolean, dark: boolean): Tone {
  const tones = TONES[dark ? 'dark' : 'light']
  if (group.some(event => event.type === 'ejection' || event.flagrant === 2)) return tones.eject
  const fouls = group.filter(event => event.type === 'foul')
  if (fouls.length === 0) return tones.tech
  if (!numbered) return tones.foul
  const top = Math.max(...fouls.map(event => event.num))
  return top >= 6 ? tones.six : top === 5 ? tones.five : top === 4 ? tones.four : tones.foul
}

function pfClass(pf: number): string {
  if (pf >= 6) return 'rounded-full bg-red-800 px-1.5 font-bold text-white dark:bg-red-400 dark:text-red-950'
  if (pf === 5) return 'font-bold text-orange-700 dark:text-orange-400'
  if (pf === 4) return 'font-bold text-amber-700 dark:text-amber-300'
  return ''
}

/** A small foul disc for lists, the legend and the detail line. */
function Disc({ tone, text, size = 14 }: { tone: Tone; text: string; size?: 14 | 16 | 18 }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center whitespace-nowrap font-bold leading-none tabular-nums"
      style={{
        minWidth: size,
        height: size,
        padding: text.length > 1 ? '0 3px' : 0,
        border: `1px solid ${tone.bd}`,
        borderRadius: tone.square ? (size >= 16 ? 4 : 3) : 999,
        background: tone.bg,
        color: tone.fg,
        fontSize: size >= 18 ? 11 : size >= 16 ? 10 : 9,
      }}
    >
      {text}
    </span>
  )
}

interface MarkLayout {
  size: number
  font: number
  charPx: number
}

const DESKTOP_MARK: MarkLayout = { size: 16, font: 10, charPx: 6 }
const PHONE_GAME_MARK: MarkLayout = { size: 16, font: 10, charPx: 6 }
const PHONE_PERIOD_MARK: MarkLayout = { size: 18, font: 11, charPx: 6.6 }

/** A marker in the lane above a row's bar, with a short stem down to it. */
function Mark({ group, tone, layout, left, on, dim, dark, label, onPick, hover }: {
  group: MarkGroup
  tone: Tone
  layout: MarkLayout
  left: string
  on: boolean
  dim: boolean
  dark: boolean
  label: string
  onPick: () => void
  /** Desktop: hovering or focusing shows the call too. */
  hover: boolean
}) {
  const half = markWidth(group.text, layout.charPx, layout.size) / 2
  const halo = dark ? '#111827' : '#FFFFFF'
  const ring = dark ? '#F3F4F6' : '#111827'
  return (
    <button
      type="button"
      data-testid="rotation-call"
      aria-label={label}
      aria-pressed={on}
      onClick={event => {
        event.stopPropagation()
        onPick()
      }}
      onMouseEnter={hover ? onPick : undefined}
      onFocus={hover ? onPick : undefined}
      className="absolute top-0 z-[4] -translate-x-1/2 cursor-pointer whitespace-nowrap p-0 text-center font-bold tabular-nums before:absolute before:-inset-x-1.5 before:-bottom-1 before:-top-1.5 before:content-[''] hover:brightness-110 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
      style={{
        left: `clamp(${half}px, ${left}, calc(100% - ${half}px))`,
        minWidth: layout.size,
        height: layout.size,
        padding: group.text.length > 1 ? '0 4px' : 0,
        border: `1px solid ${tone.bd}`,
        borderRadius: tone.square ? 4 : 999,
        background: tone.bg,
        color: tone.fg,
        fontSize: layout.font,
        lineHeight: `${layout.size - 2}px`,
        boxShadow: on ? `0 0 0 2px ${halo}, 0 0 0 4px ${ring}` : `0 0 0 1.5px ${halo}`,
        opacity: dim ? 0.45 : 1,
      }}
    >
      {group.text}
      <span aria-hidden="true" className="absolute left-1/2 top-full -ml-px h-1 w-0.5" style={{ background: tone.bd }} />
    </button>
  )
}

// ── formatting ──

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n)
}

function pmClass(n: number): string {
  return n > 0 ? 'text-emerald-700 dark:text-emerald-400' : n < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-gray-500 dark:text-gray-400'
}

function lastName(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length > 2 && /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(parts[parts.length - 1])) return parts.slice(-2).join(' ')
  return parts[parts.length - 1] ?? name
}

// ── timeline geometry ──

interface View {
  label: string
  w0: number
  w1: number
  /** Period numbers on show, for quarter labels. */
  periods: number[]
}

interface Tick { at: number; label: string; strong: boolean }
interface Line { at: number; faint?: boolean; half?: boolean }

function gameView(rotation: Rotation): View {
  return { label: 'Game', w0: 0, w1: rotation.total, periods: Array.from({ length: rotation.periods }, (_, i) => i + 1) }
}

function periodView(period: number): View {
  return { label: periodName(period), w0: periodStart(period), w1: periodEnd(period), periods: [period] }
}

/** Clock ticks, faint minute lines and period breaks for a view. */
function axis(view: View, compact: boolean): { ticks: Tick[]; grid: Line[]; breaks: Line[] } {
  const ticks: Tick[] = []
  const grid: Line[] = []
  const breaks: Line[] = []
  if (view.periods.length === 1) {
    const period = view.periods[0]
    const minutes = periodLength(period) / 60
    const step = period <= 4 ? 3 : 1
    for (let k = 0; k <= minutes; k++) {
      const at = view.w0 + k * 60
      if (k % step === 0) ticks.push({ at, label: String(minutes - k), strong: k === 0 || k === minutes || (period <= 4 && k % 6 === 0) })
      if (k > 0 && k < minutes) grid.push({ at, faint: k % step !== 0 })
    }
    return { ticks, grid, breaks }
  }
  const marks = compact ? [0, 6] : [0, 3, 6, 9]
  for (const period of view.periods) {
    const start = periodStart(period)
    if (period <= 4) {
      for (const minute of marks) {
        ticks.push({ at: start + minute * 60, label: String(12 - minute), strong: minute === 0 })
        if (minute > 0) grid.push({ at: start + minute * 60 })
      }
    } else {
      ticks.push({ at: start, label: '5', strong: true })
    }
    if (period > 1) breaks.push({ at: start, half: period === 3 })
  }
  ticks.push({ at: view.w1, label: '0', strong: false })
  return { ticks, grid, breaks }
}

function makeScale(view: View) {
  const span = view.w1 - view.w0
  const clamp = (t: number) => Math.min(Math.max(t, view.w0), view.w1)
  return {
    span,
    left: (t: number) => `${(((clamp(t) - view.w0) / span) * 100).toFixed(3)}%`,
    width: (sec: number) => `${((sec / span) * 100).toFixed(3)}%`,
    inView: (x: Pick<Span, 'start' | 'end'>) => Math.max(0, Math.min(x.end, view.w1) - Math.max(x.start, view.w0)),
  }
}

// ── the comparison ──

interface Comparison {
  picked: PlayerRotation[]
  shared: Span[]
  sharedSeconds: number
}

function compare(team: TeamRotation, picks: string[]): Comparison {
  const picked = picks.map(id => team.players.find(player => player.id === id)).filter((p): p is PlayerRotation => Boolean(p))
  const shared = picked.length >= 2 ? together(picked.map(player => player.stints)) : []
  return { picked, shared, sharedSeconds: seconds(shared) }
}

interface Shared {
  rotation: Rotation
  team: BoxTeamBox
  rot: TeamRotation
  side: Side
  colors: Palette
  picks: string[]
  setPicks: (next: string[]) => void
  cmp: Comparison
  mineIds?: ReadonlySet<string>
  dark: boolean
  /** This side's fouls, technicals and ejections; null when the plays carry no player ids. */
  fouls: TeamFouls | null
  showFouls: boolean
  setShowFouls: (on: boolean) => void
}

/** A player's calls, and whether their foul numbers agree with the box score's PF. */
function callsOf(shared: Shared, player: PlayerRotation): { events: FoulEvent[]; numbered: boolean } {
  const events = shared.fouls?.players.get(player.id) ?? []
  return { events, numbered: numbersMatch(events, player.player.pf) }
}

const TEAM_ROW = 'team'

/** Calls for the team's own row: team technicals, a coach's, and those of anyone with no stint. */
function teamCalls(shared: Shared): FoulEvent[] {
  const { fouls, rot } = shared
  if (!fouls) return []
  const onTimeline = new Set(rot.players.map(player => player.id))
  const others: FoulEvent[] = []
  for (const [id, events] of fouls.players) {
    if (onTimeline.has(id)) continue
    for (const event of events) {
      const what = event.type === 'technical' ? `Technical on ${event.who}` : event.type === 'ejection' ? `${event.who} ejected` : `${event.what}: ${event.who}`
      others.push({ ...event, team: true, what })
    }
  }
  return [...fouls.team, ...others].sort((a, b) => a.order - b.order)
}

function teamName(team: BoxTeamBox): string {
  return `${team.abbreviation || team.name} team`
}

/** Markers for one row in this view, grouped for the track's width. */
function rowMarks(events: FoulEvent[], numbered: boolean, view: View, width: number, layout: MarkLayout): MarkGroup[] {
  const inView = events.filter(event => event.t >= view.w0 && event.t <= view.w1)
  return groupMarks(inView, { w0: view.w0, span: view.w1 - view.w0, width, charPx: layout.charPx, minPx: layout.size, numbered })
}

interface CallView {
  group: MarkGroup
  tone: Tone
  title: string
  what: string
  after: string
  ejected: boolean
}

function describeCall(group: MarkGroup, all: FoulEvent[], numbered: boolean, stints: Span[], shared: Shared): CallView {
  return {
    group,
    tone: toneFor(group.events, numbered, shared.dark),
    title: callTitle(group.events, all, numbered),
    what: callWhat(group.events),
    after: callAfter(group.events, all, stints, shared.rotation.total),
    ejected: group.events.some(event => event.type === 'ejection'),
  }
}

/** The official PF as a number, or null when the box has none. */
function boxPf(pf: string): number | null {
  const n = Number(pf)
  return pf.trim() !== '' && Number.isFinite(n) ? n : null
}

/** The box score's +/-, or null when it has none. */
function boxPlusMinus(raw: string): number | null {
  const text = raw.trim().replace(/^\+/, '')
  const n = Number(text)
  return text !== '' && Number.isFinite(n) ? n : null
}

const PM_NOTE = "The box score's +/- is ESPN's official number. This one adds up the score changes in the stints below, from the play-by-play, and the two can differ."

/** One pick's fouls for the summary: "2 PF · 2 technicals", and an ejection or foul-out. */
function pickFouls(shared: Shared, player: PlayerRotation): { text: string; alert: string } {
  if (!shared.fouls) return { text: '', alert: '' }
  const { events } = callsOf(shared, player)
  const pf = boxPf(player.player.pf)
  const techs = technicals(events)
  const ejected = ejection(events)
  const text = [pf != null ? `${pf} PF` : '', techs ? `${techs} ${techs === 1 ? 'technical' : 'technicals'}` : ''].filter(Boolean).join(' · ')
  const alert = ejected ? `Ejected ${clockLabel(ejected.t)}` : pf != null && pf >= 6 ? 'Fouled out' : ''
  return { text, alert }
}

/** The team's fouls in one line, for the desktop toggle row. */
function teamFoulLine(shared: Shared): string {
  const { fouls, team } = shared
  if (!fouls) return ''
  const players = [...fouls.players.values()]
  const pf = boxPf(team.totals.pf) ?? players.reduce((sum, events) => sum + events.filter(event => event.type === 'foul').length, 0)
  const teamTechs = fouls.team.filter(event => event.type === 'technical').length
  const techs = players.reduce((sum, events) => sum + technicals(events), 0) + teamTechs
  const ejected = players.filter(events => ejection(events)).length
  const parts = [`${pf} personal fouls`]
  if (techs > 0) parts.push(`${techs} ${techs === 1 ? 'technical' : 'technicals'}${teamTechs ? ` (${teamTechs} on the team)` : ''}`)
  if (ejected > 0) parts.push(`${ejected} ejected`)
  return `${team.abbreviation}: ${parts.join(' · ')}`
}

/** Calls inside a stint or a stretch, as discs with when (one pick) or who (several). */
function stretchCalls(shared: Shared, x: Pick<Span, 'start' | 'end'>): { key: string; discs: { tone: Tone; text: string }[]; when: string }[] {
  const multi = shared.cmp.picked.length >= 2
  const items = shared.cmp.picked
    .flatMap(player => {
      const { events, numbered } = callsOf(shared, player)
      return events.filter(event => event.t >= x.start && event.t <= x.end).map(event => ({ event, numbered, who: lastName(player.player.name) }))
    })
    .sort((a, b) => a.event.order - b.event.order)
  const chips: { key: string; discs: { tone: Tone; text: string }[]; when: string }[] = []
  for (const { event, numbered, who } of items) {
    const when = multi ? who : clockLabel(event.t)
    const key = `${when}|${event.t}`
    const disc = { tone: toneFor([event], numbered, shared.dark), text: markText(event, numbered) }
    const last = chips[chips.length - 1]
    if (last && last.key === key) last.discs.push(disc)
    else chips.push({ key, discs: [disc], when })
  }
  return chips
}

function togglePick(shared: Shared, id: string) {
  const { picks, setPicks } = shared
  setPicks(picks.includes(id) ? picks.filter(x => x !== id) : [...picks, id])
}

/** What the summary says: one pick = his stints, two or more = the stretches they shared. */
function summary(shared: Shared) {
  const { cmp, side, rotation } = shared
  const live = rotation.live
  const elapsed = live && rotation.now != null ? rotation.now : rotation.total
  const n = cmp.picked.length
  if (n === 1) {
    const player = cmp.picked[0]
    const pm = totalPlusMinus(side, player.stints)
    return {
      together: false,
      name: player.player.name,
      total: mmss(seconds(player.stints)),
      count: `${player.stints.length} ${player.stints.length === 1 ? 'stint' : 'stints'}`,
      pct: '',
      pm,
      list: player.stints,
      shares: [] as { name: string; own: string; pct: string }[],
      nowNote: live && player.player.on_court ? 'on the court now' : '',
    }
  }
  const pm = totalPlusMinus(side, cmp.shared)
  const lastOpen = cmp.shared.length > 0 && cmp.shared[cmp.shared.length - 1].open
  return {
    together: true,
    name: cmp.picked.map(player => lastName(player.player.name)).join(' + '),
    total: mmss(cmp.sharedSeconds),
    count: `${cmp.shared.length} ${cmp.shared.length === 1 ? 'stretch' : 'stretches'}`,
    pct: `${Math.round((cmp.sharedSeconds / Math.max(elapsed, 1)) * 100)}% of the game${live ? ' so far' : ''}`,
    pm,
    list: cmp.shared,
    shares: cmp.picked.map(player => {
      const own = seconds(player.stints)
      return { name: lastName(player.player.name), own: mmss(own), pct: own > 0 ? `${Math.round((cmp.sharedSeconds / own) * 100)}%` : '—' }
    }),
    nowNote: live && lastOpen ? 'on together now' : '',
  }
}

// ── pieces ──

function Check({ on, color, size }: { on: boolean; color: string; size: 'sm' | 'md' }) {
  const box = size === 'md' ? 'h-[18px] w-[18px] rounded' : 'h-3.5 w-3.5 rounded-[3px]'
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center border-[1.5px] ${box} ${on ? '' : 'border-gray-400 dark:border-gray-500'}`}
      style={on ? { background: color, borderColor: color } : undefined}
    >
      <svg width={size === 'md' ? 12 : 10} height={size === 'md' ? 12 : 10} viewBox="0 0 12 12" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: on ? 1 : 0 }}>
        <path d="M2.5 6.2l2.3 2.3 4.7-5" />
      </svg>
    </span>
  )
}

/** Track background: minute lines, period breaks, hatched future, now line. `bare` drops the fill and minute lines. */
function Track({ view, height, colors, rotation, compact, bare = false, children }: {
  view: View
  height: number
  colors: Palette
  rotation: Rotation
  compact: boolean
  bare?: boolean
  children: ReactNode
}) {
  const scale = makeScale(view)
  const { grid, breaks } = axis(view, compact)
  const now = rotation.live ? rotation.now : null
  const futureFrom = now != null && now < view.w1 ? Math.max(now, view.w0) : null
  return (
    <div className="relative w-full rounded-[3px]" style={{ height, background: bare ? 'transparent' : colors.track }}>
      {!bare && grid.map(line => (
        <span key={`g${line.at}`} aria-hidden="true" className="absolute inset-y-0 w-px bg-white dark:bg-gray-900" style={{ left: scale.left(line.at), opacity: line.faint ? 0.5 : 1 }} />
      ))}
      {futureFrom != null && (
        <span
          aria-hidden="true"
          data-testid="rotation-future"
          className="absolute inset-y-0 right-0 rounded-r-[3px]"
          style={{ left: scale.left(futureFrom), background: `repeating-linear-gradient(135deg, ${colors.hatch} 0 2px, transparent 2px 6px)` }}
        />
      )}
      {breaks.map(line => (
        <span
          key={`b${line.at}`}
          aria-hidden="true"
          className={`absolute w-px ${compact ? '-top-1 -bottom-1' : '-top-[7px] -bottom-[7px]'} ${line.half ? 'bg-gray-400 dark:bg-gray-500' : 'bg-gray-300 dark:bg-gray-600'}`}
          style={{ left: scale.left(line.at) }}
        />
      ))}
      {children}
      {now != null && now > view.w0 && now < view.w1 && (
        <span aria-hidden="true" data-testid="rotation-now" className="absolute -top-1 -bottom-1 z-[3] -ml-px w-0.5 bg-rose-600 dark:bg-rose-400" style={{ left: scale.left(now) }} />
      )}
    </div>
  )
}

/** One stint's bar. Picked players with company show the shared parts in full color. */
function stintStyle(scale: ReturnType<typeof makeScale>, a: number, b: number, background: string, open: boolean): CSSProperties {
  return {
    left: scale.left(a),
    width: scale.width(b - a),
    background,
    borderRadius: open ? '3px 0 0 3px' : 3,
  }
}

function sharedSegments(shared: Span[], a: number, b: number): { left: string; width: string }[] {
  const w = b - a
  return shared
    .filter(x => x.end > a && x.start < b)
    .map(x => {
      const xa = Math.max(x.start, a)
      const xb = Math.min(x.end, b)
      return { left: `${(((xa - a) / w) * 100).toFixed(2)}%`, width: `${(((xb - xa) / w) * 100).toFixed(2)}%` }
    })
}

function Legend({ shared, compact, merged }: { shared: Shared; compact: boolean; merged: boolean }) {
  const { colors, cmp, rotation, fouls, showFouls, dark } = shared
  const multi = cmp.picked.length >= 2
  const swatch = (background: string) => <span aria-hidden="true" className="inline-block h-2 w-3.5 rounded-sm" style={{ background }} />
  const calls = fouls && showFouls ? [...fouls.players.values()].flat().concat(fouls.team) : []
  const has = (test: (event: FoulEvent) => boolean) => calls.some(test)
  const tones = TONES[dark ? 'dark' : 'light']
  const item = 'inline-flex items-center gap-1.5'
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">
      <span className={item}>{swatch(colors.bar)}On the floor</span>
      {multi && (
        <>
          <span className={item}>{swatch(colors.solo)}{compact ? 'Without the others' : 'On without the others'}</span>
          <span className={item}>{swatch(colors.together)}{compact ? 'Together' : 'All picked players on together'}</span>
        </>
      )}
      {calls.length > 0 && (
        <>
          <span className={item}><Disc tone={tones.foul} text="2" />Foul number</span>
          <span className="inline-flex items-center gap-1"><Disc tone={tones.four} text="4" /><Disc tone={tones.five} text="5" /><span className="ml-0.5">{compact ? 'Trouble' : 'Foul trouble'}</span></span>
          {has(event => event.num >= 6) && <span className={item}><Disc tone={tones.six} text="6" />Fouled out</span>}
          {has(event => event.flagrant > 0) && <span className={item}><Disc tone={tones.five} text="5F" />Flagrant, counts as a foul</span>}
          {has(event => event.type === 'technical') && (
            <span className="inline-flex items-center gap-1">
              <Disc tone={tones.tech} text="T" />
              {has(event => event.tech > 1) && <Disc tone={tones.tech} text="T2" />}
              <span className="ml-0.5">{has(event => event.tech > 1) ? 'Technical, 2nd technical' : 'Technical'}{compact ? '' : ' (not one of the six)'}</span>
            </span>
          )}
          {has(event => event.type === 'ejection') && <span className={item}><Disc tone={tones.eject} text="EJ" />Ejected</span>}
          {merged && <span className={item}><Disc tone={tones.foul} text="1·2" />{compact ? 'Close together: zoom in to split' : 'Too close to show apart'}</span>}
        </>
      )}
      {rotation.live && (
        <>
          <span className={item}><span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${ON_COURT_DOT_CLASS}`} />On the court now</span>
          <span className={item}><span aria-hidden="true" className="h-3 w-0.5 bg-rose-600 dark:bg-rose-400" />Game clock</span>
          <span className={item}>
            <span aria-hidden="true" className="inline-block h-2 w-3.5 rounded-sm" style={{ background: `repeating-linear-gradient(135deg, ${colors.hatch} 0 2px, transparent 2px 6px)` }} />
            Still to play
          </span>
        </>
      )}
      {!compact && (
        <span className={item}><span aria-hidden="true" className="h-3 w-px bg-gray-400 dark:bg-gray-500" />Quarter break</span>
      )}
      <span>
        From the play-by-play.{compact ? '' : fouls ? ' MIN and PF are the official box score;' : ' MIN is the official box score;'} +/- is the score change while on the floor.
      </span>
    </div>
  )
}

function Discs({ discs }: { discs: { tone: Tone; text: string }[] }) {
  return (
    <>
      {discs.map((disc, i) => <Disc key={i} tone={disc.tone} text={disc.text} />)}
    </>
  )
}

function StretchList({ shared, label, compact }: { shared: Shared; label: string; compact: boolean }) {
  const s = summary(shared)
  const multi = shared.cmp.picked.length >= 2
  const withFouls = Boolean(shared.fouls && shared.showFouls)
  if (s.list.length === 0) return null
  if (compact) {
    return (
      <div role="table" aria-label={label}>
        {s.list.map((x, i) => {
          const pm = spanPlusMinus(shared.side, x)
          const discs = withFouls ? stretchCalls(shared, x).flatMap(chip => chip.discs) : []
          return (
            <div role="row" key={x.start} className="flex items-center gap-2 py-1 text-[13px] tabular-nums">
              <span role="cell" className="w-3.5 shrink-0 text-gray-500 dark:text-gray-400">{i + 1}</span>
              <span role="cell" className="min-w-0 flex-1 truncate text-gray-700 dark:text-gray-200">{rangeLabel(x)}</span>
              {withFouls && <span role="cell" className="flex shrink-0 justify-end gap-[3px]"><Discs discs={discs} /></span>}
              <span role="cell" className="w-11 shrink-0 text-right font-semibold text-gray-900 dark:text-gray-100">{mmss(x.end - x.start)}</span>
              <span role="cell" className={`w-8 shrink-0 text-right font-semibold ${pmClass(pm)}`}>{signed(pm)}</span>
            </div>
          )
        })}
      </div>
    )
  }
  const cols = withFouls
    ? 'grid grid-cols-[28px_minmax(0,1fr)_minmax(0,1fr)_56px_44px_minmax(0,1.5fr)] gap-2'
    : 'grid grid-cols-[28px_minmax(0,1fr)_minmax(0,1fr)_56px_44px] gap-2'
  return (
    <div role="table" aria-label={label} className={`mt-2.5 ${withFouls ? 'max-w-[780px]' : 'max-w-[520px]'} border-t border-gray-200 dark:border-gray-700`}>
      <div role="row" className={`${cols} pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400`}>
        <span role="columnheader">#</span>
        <span role="columnheader">{multi ? 'Together from' : 'In'}</span>
        <span role="columnheader">{multi ? 'Until' : 'Out'}</span>
        <span role="columnheader" className="text-right">Time</span>
        <span role="columnheader" className="text-right">+/-</span>
        {withFouls && <span role="columnheader" className="pl-3.5">Fouls</span>}
      </div>
      {s.list.map((x, i) => {
        const pm = spanPlusMinus(shared.side, x)
        const chips = withFouls ? stretchCalls(shared, x) : []
        return (
          <div role="row" key={x.start} className={`${cols} items-center py-0.5 tabular-nums`}>
            <span role="cell" className="text-gray-500 dark:text-gray-400">{i + 1}</span>
            <span role="cell">{clockLabel(x.start)}</span>
            <span role="cell">{x.open ? 'Now' : clockLabel(x.end, true)}</span>
            <span role="cell" className="text-right font-semibold text-gray-900 dark:text-gray-100">{mmss(x.end - x.start)}</span>
            <span role="cell" className={`text-right font-semibold ${pmClass(pm)}`}>{signed(pm)}</span>
            {withFouls && (
              <span role="cell" className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-3.5">
                {chips.length === 0 && <span className="text-gray-400 dark:text-gray-500">—</span>}
                {chips.map(chip => (
                  <span key={chip.key} className="inline-flex items-center gap-[3px] text-[11px] text-gray-600 dark:text-gray-300">
                    <Discs discs={chip.discs} />
                    <span className="ml-0.5">{chip.when}</span>
                  </span>
                ))}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

function groupsOf(rot: TeamRotation) {
  return [
    { label: 'Starters', players: rot.players.filter(player => player.starter) },
    { label: 'Bench', players: rot.players.filter(player => !player.starter) },
  ].filter(group => group.players.length > 0)
}

function isMine(ids: ReadonlySet<string> | undefined, id: string) {
  return Boolean(ids && id && ids.has(id))
}

/** "+/- −12 · box score −10 (i)": the stint total, and ESPN's official number when it differs. */
function PlusMinusNote({ boxPm, open, setOpen }: { boxPm: number; open: boolean; setOpen: (open: boolean) => void }) {
  return (
    <>
      <span className="text-gray-500 dark:text-gray-400">box score </span>
      <b className={pmClass(boxPm)}>{signed(boxPm)}</b>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label="Why two +/- numbers?"
        className="ml-1 inline-grid h-4 w-4 place-items-center rounded-full border border-gray-300 align-[-2px] text-[10px] font-bold leading-none text-gray-500 hover:border-gray-500 hover:text-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:border-gray-600 dark:text-gray-400 dark:hover:text-gray-100"
      >
        i
      </button>
    </>
  )
}

function FoulsToggle({ on, set, compact }: { on: boolean; set: (on: boolean) => void; compact: boolean }) {
  return (
    <button
      type="button"
      onClick={() => set(!on)}
      aria-pressed={on}
      className={
        compact
          ? 'inline-flex min-h-10 shrink-0 items-center gap-[7px] px-1 text-xs font-semibold text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:text-gray-100'
          : 'inline-flex h-[30px] items-center gap-[7px] rounded-full border border-gray-300 bg-white pl-[9px] pr-3 text-xs font-semibold text-gray-900 hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100'
      }
    >
      <Check on={on} color="#4F46E5" size={compact ? 'md' : 'sm'} />
      {compact ? 'Fouls' : 'Fouls on the timeline'}
    </button>
  )
}

// ── desktop ──

type Detail =
  | { side: Side; kind: 'stint'; id: string; index: number }
  | { side: Side; kind: 'call'; id: string; orders: number[] }

function DesktopBody({ shared }: { shared: Shared }) {
  const { rotation, rot, colors, cmp, team, side, picks, setPicks, mineIds, fouls, showFouls, setShowFouls, dark } = shared
  const [detail, setDetail] = useState<Detail | null>(null)
  const [pmOpen, setPmOpen] = useState(false)
  const [axisRef, trackWidth] = useTrackWidth(760)
  const view = gameView(rotation)
  const scale = makeScale(view)
  const { ticks } = axis(view, false)
  const n = cmp.picked.length
  const s = summary(shared)
  const active = detail && detail.side === side ? detail : null
  const lane = Boolean(fouls && showFouls)
  const grid = fouls ? 'grid grid-cols-[200px_minmax(0,1fr)_44px_30px] items-center gap-3' : 'grid grid-cols-[200px_minmax(0,1fr)_48px] items-center gap-3'

  const rows = new Map(rot.players.map(player => {
    const { events, numbered } = callsOf(shared, player)
    return [player.id, { events, numbered, marks: lane ? rowMarks(events, numbered, view, trackWidth, DESKTOP_MARK) : [] }]
  }))
  const teamEvents = lane ? teamCalls(shared) : []
  const teamMarks = rowMarks(teamEvents, true, view, trackWidth, DESKTOP_MARK)
  const merged = [...rows.values()].some(row => row.marks.some(mark => mark.events.length > 1)) || teamMarks.some(mark => mark.events.length > 1)
  const isOn = (id: string, group: MarkGroup) => active?.kind === 'call' && active.id === id && group.events.some(event => active.orders.includes(event.order))
  const pickCall = (id: string, group: MarkGroup) => () => setDetail({ side, kind: 'call', id, orders: group.events.map(event => event.order) })

  let stintDetail: { player: PlayerRotation; stint: Span; index: number } | null = null
  let callDetail: (CallView & { name: string; jersey: string }) | null = null
  if (active?.kind === 'stint') {
    const player = rot.players.find(p => p.id === active.id)
    const stint = player?.stints[active.index]
    if (player && stint) stintDetail = { player, stint, index: active.index }
  } else if (active?.kind === 'call') {
    if (active.id === TEAM_ROW) {
      const group = teamMarks.find(mark => isOn(TEAM_ROW, mark))
      if (group) callDetail = { ...describeCall(group, teamEvents, true, [], shared), name: teamName(team), jersey: '' }
    } else {
      const player = rot.players.find(p => p.id === active.id)
      const row = player ? rows.get(player.id) : undefined
      const group = row?.marks.find(mark => isOn(active.id, mark))
      if (player && row && group) callDetail = { ...describeCall(group, row.events, row.numbered, player.stints, shared), name: player.player.name, jersey: player.player.jersey }
    }
  }

  const single = n === 1 ? cmp.picked[0] : null
  const foulFacts = single ? pickFouls(shared, single) : { text: '', alert: '' }
  const boxPm = single && !rotation.live ? boxPlusMinus(single.player.plus_minus) : null
  const pmDiffers = boxPm != null && boxPm !== s.pm

  return (
    <>
      <div aria-live="polite" className="rounded-lg bg-gray-50 px-3 py-2.5 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-200">
        {n === 0 ? (
          <p className="flex min-h-7 items-center gap-2 text-gray-500 dark:text-gray-400">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="8" cy="8" r="6.5" /><path d="M8 7.2v4M8 4.8v.1" /></svg>
            Click player names below to highlight them and see how many minutes they shared, in total and stretch by stretch.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              {cmp.picked.map(player => (
                <button
                  key={player.id}
                  type="button"
                  onClick={() => setPicks(picks.filter(id => id !== player.id))}
                  aria-label={`Remove ${player.player.name} from the comparison`}
                  className="inline-flex h-7 items-center gap-1.5 rounded-full border border-gray-200 bg-white pl-2.5 pr-2 text-xs font-semibold text-gray-900 hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                >
                  <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ background: colors.bar }} />
                  {lastName(player.player.name)}
                  <svg aria-hidden="true" width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="text-gray-400"><path d="M3 3l6 6M9 3l-6 6" /></svg>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPicks([])}
                className="ml-auto h-7 rounded px-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:text-indigo-300"
              >
                Clear
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className={`text-[11px] font-semibold uppercase tracking-wider ${s.together ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-500 dark:text-gray-400'}`}>
                {s.together ? 'Together' : `${s.name} on the floor`}
              </span>
              <span className="text-2xl font-bold leading-none tabular-nums text-gray-900 dark:text-gray-100">{s.total}</span>
              <span className="text-gray-500 dark:text-gray-400">{[s.together ? s.pct : '', s.count, foulFacts.text, s.nowNote].filter(Boolean).join(' · ')}</span>
              {foulFacts.alert && <span className="font-bold text-red-800 dark:text-red-400">{foulFacts.alert}</span>}
              <span className="tabular-nums">
                <span className="text-gray-500 dark:text-gray-400">+/- </span><b className={pmClass(s.pm)}>{signed(s.pm)}</b>
                {pmDiffers && <><span className="text-gray-500 dark:text-gray-400"> · </span><PlusMinusNote boxPm={boxPm} open={pmOpen} setOpen={setPmOpen} /></>}
              </span>
            </div>
            {pmDiffers && pmOpen && <p data-testid="rotation-pm-note" className="mt-1 text-gray-500 dark:text-gray-400">{PM_NOTE}</p>}
            {n >= 2 && (
              <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 tabular-nums text-gray-500 dark:text-gray-400">
                {s.shares.map(x => (
                  <span key={x.name}><b className="font-semibold text-gray-700 dark:text-gray-200">{x.name}</b> {x.own} on the floor · {x.pct} of it together</span>
                ))}
              </div>
            )}
            <StretchList shared={shared} label={n >= 2 ? 'Stretches on the floor together' : 'Stints'} compact={false} />
            {n >= 2 && cmp.shared.length === 0 && (
              <p className="mt-2 text-gray-500 dark:text-gray-400">They were never on the floor at the same time.</p>
            )}
          </>
        )}
      </div>

      <div aria-live="polite" data-testid="rotation-detail" className="mt-2 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-dashed border-gray-200 px-3 py-1.5 text-xs text-gray-700 dark:border-gray-700 dark:text-gray-200">
        {callDetail ? (
          <>
            <span className="inline-flex items-center gap-2 font-semibold text-gray-900 dark:text-gray-100">
              <Disc tone={callDetail.tone} text={callDetail.group.text} size={16} />
              {callDetail.jersey && <span className="text-[11px] font-medium tabular-nums text-gray-500 dark:text-gray-400">{callDetail.jersey}</span>}
              {callDetail.name}
            </span>
            <span className="font-bold" style={{ color: callDetail.tone.text }}>{callDetail.title}</span>
            <span className="tabular-nums">{callDetail.what}</span>
            <span className={callDetail.ejected ? 'font-bold text-red-800 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}>{callDetail.after}</span>
          </>
        ) : stintDetail ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold text-gray-900 dark:text-gray-100">
              <span className="text-[11px] font-medium tabular-nums text-gray-500 dark:text-gray-400">{stintDetail.player.player.jersey}</span>
              {stintDetail.player.player.name}
            </span>
            <span className="text-gray-500 dark:text-gray-400">Stint {stintDetail.index + 1} of {stintDetail.player.stints.length}</span>
            <span className="tabular-nums">
              <span className="text-gray-500 dark:text-gray-400">In </span>{clockLabel(stintDetail.stint.start)}
              <span className="text-gray-500 dark:text-gray-400">{'  →  '}Out </span>{stintDetail.stint.open ? 'now' : clockLabel(stintDetail.stint.end, true)}
            </span>
            <span className="tabular-nums"><span className="text-gray-500 dark:text-gray-400">On floor </span><b className="text-gray-900 dark:text-gray-100">{mmss(stintDetail.stint.end - stintDetail.stint.start)}</b></span>
            <span className="tabular-nums"><span className="text-gray-500 dark:text-gray-400">+/- </span><b className={pmClass(spanPlusMinus(side, stintDetail.stint))}>{signed(spanPlusMinus(side, stintDetail.stint))}</b></span>
            {lane && (() => {
              const row = rows.get(stintDetail.player.id)
              const inside = (row?.events ?? []).filter(event => event.t >= stintDetail.stint.start && event.t <= stintDetail.stint.end)
              if (!row || inside.length === 0) return null
              return (
                <span className="inline-flex items-center gap-1">
                  <span className="mr-0.5 text-gray-500 dark:text-gray-400">Fouls</span>
                  <Discs discs={inside.map(event => ({ tone: toneFor([event], row.numbered, dark), text: markText(event, row.numbered) }))} />
                </span>
              )
            })()}
            {n >= 2 && picks.includes(stintDetail.player.id) && (
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {mmss(overlapSeconds(cmp.shared, stintDetail.stint.start, stintDetail.stint.end))} of it with all picked players
              </span>
            )}
          </>
        ) : (
          <span className="text-gray-500 dark:text-gray-400">Hover a bar for that stint&apos;s check-in, check-out and +/-{lane ? ', or a marker for the call' : ''}.</span>
        )}
      </div>

      {fouls && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <FoulsToggle on={showFouls} set={setShowFouls} compact={false} />
          {showFouls && <span className="text-[11px] text-gray-500 dark:text-gray-400">{teamFoulLine(shared)}. Hover a marker for the call.</span>}
        </div>
      )}

      <div role="group" aria-label={`${team.name} rotation: each bar is a stint on the floor${lane ? ', each marker a foul, technical or ejection' : ''}`} className={fouls ? 'mt-2' : 'mt-3'}>
        <div className={`${grid} items-end pb-1.5`}>
          <span className="text-[11px] text-gray-500 dark:text-gray-400">Clock: minutes left in the quarter</span>
          <div ref={axisRef} className="relative h-8" aria-hidden="true">
            {view.periods.map(period => (
              <span
                key={period}
                className="absolute top-0 -translate-x-1/2 text-[11px] font-bold tracking-wide text-gray-700 dark:text-gray-200"
                style={{ left: scale.left((periodStart(period) + periodEnd(period)) / 2) }}
              >
                {periodName(period)}
              </span>
            ))}
            {ticks.map((tick, i) => (
              <span
                key={`${tick.at}-${i}`}
                className={`absolute top-[18px] text-[10px] tabular-nums ${tick.strong ? 'font-semibold text-gray-700 dark:text-gray-200' : 'text-gray-500 dark:text-gray-400'} ${i === 0 ? '' : i === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`}
                style={{ left: scale.left(tick.at) }}
              >
                {tick.label}
              </span>
            ))}
          </div>
          <span className="text-right text-[11px] font-semibold tracking-wide text-gray-500 dark:text-gray-400">MIN</span>
          {fouls && <span className="text-right text-[11px] font-semibold tracking-wide text-gray-500 dark:text-gray-400">PF</span>}
        </div>

        {n >= 2 && (
          <div className={`${grid} -mx-2 mb-1 mt-0.5 min-h-9 rounded-md bg-emerald-50 px-2 dark:bg-emerald-950/60`} data-testid="rotation-together">
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">Together</span>
              <span className="truncate text-[11px] text-gray-700 dark:text-gray-200">{s.name}</span>
            </span>
            <Track view={view} height={16} colors={colors} rotation={rotation} compact={false}>
              {cmp.shared.map(x => {
                const w = x.end - x.start
                return (
                  <span
                    key={x.start}
                    className="absolute inset-y-0 flex min-w-[3px] items-center justify-center overflow-hidden whitespace-nowrap text-[10px] font-bold tabular-nums"
                    style={{ ...stintStyle(scale, x.start, x.end, colors.together, x.open), color: colors.togetherInk }}
                  >
                    {w / view.w1 >= 0.065 ? mmss(w) : ''}
                  </span>
                )
              })}
            </Track>
            <span className="text-right text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{mmss(cmp.sharedSeconds)}</span>
            {fouls && <span />}
          </div>
        )}

        {groupsOf(rot).map(group => (
          <div key={group.label}>
            <p className="pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{group.label}</p>
            {group.players.map(player => {
              const picked = picks.includes(player.id)
              const mode = n === 0 ? 'all' : picked ? 'picked' : 'dim'
              const split = mode === 'picked' && n >= 2
              const base = mode === 'dim' ? colors.dim : split ? colors.solo : colors.bar
              const mine = isMine(mineIds, player.id)
              const row = rows.get(player.id)!
              const ejected = ejection(row.events)
              const pf = boxPf(player.player.pf)
              return (
                <div
                  key={player.id}
                  data-testid="rotation-row"
                  className={`${grid} -mx-2 ${lane ? 'h-[42px]' : 'h-8'} rounded border-t border-gray-100 px-2 dark:border-gray-800 ${mine ? 'bg-blue-50 shadow-[inset_3px_0_0_0_#2563eb] dark:bg-blue-950' : picked ? 'bg-gray-50 dark:bg-gray-800/60' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => togglePick(shared, player.id)}
                    aria-pressed={picked}
                    aria-label={`${picked ? 'Remove' : 'Compare'} ${player.player.name}`}
                    className="-ml-1 flex h-7 min-w-0 items-center gap-2 rounded px-1 text-left text-xs hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:hover:bg-gray-800"
                  >
                    <Check on={picked} color={colors.bar} size="sm" />
                    <span className="w-4 shrink-0 text-right text-[11px] font-medium tabular-nums text-gray-500 dark:text-gray-400">{player.player.jersey}</span>
                    <span className={`truncate ${mode === 'dim' ? 'font-medium text-gray-500 dark:text-gray-400' : picked ? 'font-bold text-gray-900 dark:text-gray-100' : 'font-medium text-gray-900 dark:text-gray-100'}`}>
                      {player.player.name}
                    </span>
                    {ejected && (
                      <span title={`Ejected ${clockLabel(ejected.t)}`} className="shrink-0 rounded-[3px] bg-red-800 px-1 text-[9px] font-bold leading-[14px] text-white dark:bg-red-400 dark:text-red-950">EJ</span>
                    )}
                    {rotation.live && player.player.on_court && (
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ON_COURT_DOT_CLASS}`} title="On court" aria-label="On court" />
                    )}
                  </button>
                  <div className="relative" style={{ height: lane ? 36 : 16 }}>
                    <div className="absolute inset-x-0 bottom-0">
                      <Track view={view} height={16} colors={colors} rotation={rotation} compact={false}>
                        {player.stints.map((stint, index) => {
                          const w = stint.end - stint.start
                          const on = active?.kind === 'stint' && active.id === player.id && active.index === index
                          const segments = split ? sharedSegments(cmp.shared, stint.start, stint.end) : []
                          const label = !split && mode !== 'dim' && w / view.w1 >= 0.065 ? mmss(w) : ''
                          const pick = () => setDetail({ side, kind: 'stint', id: player.id, index })
                          return (
                            <button
                              key={stint.start}
                              type="button"
                              className={`absolute inset-y-0 min-w-[3px] cursor-pointer overflow-hidden border-0 p-0 hover:brightness-110 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${on ? 'z-[2] outline-2 outline-offset-1 outline-gray-900 dark:outline-gray-100' : ''}`}
                              style={stintStyle(scale, stint.start, stint.end, base, stint.open)}
                              onClick={pick}
                              onMouseEnter={pick}
                              onFocus={pick}
                              aria-pressed={on}
                              aria-label={`${player.player.name}, stint ${index + 1} of ${player.stints.length}: in ${clockLabel(stint.start)}, out ${stint.open ? 'now' : clockLabel(stint.end, true)}, ${mmss(w)} on the floor, ${signed(spanPlusMinus(side, stint))}`}
                            >
                              {segments.map(seg => (
                                <span key={seg.left} className="absolute inset-y-0" style={{ left: seg.left, width: seg.width, background: colors.bar }} />
                              ))}
                              <span className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden whitespace-nowrap text-[10px] font-semibold tabular-nums" style={{ color: colors.ink }}>
                                {label}
                              </span>
                            </button>
                          )
                        })}
                      </Track>
                    </div>
                    {row.marks.map(mark => (
                      <Mark
                        key={mark.events[0].order}
                        group={mark}
                        tone={toneFor(mark.events, row.numbered, dark)}
                        layout={DESKTOP_MARK}
                        left={scale.left(mark.at)}
                        on={isOn(player.id, mark)}
                        dim={mode === 'dim'}
                        dark={dark}
                        label={`${player.player.name}, ${callTitle(mark.events, row.events, row.numbered)}: ${callWhat(mark.events)}`}
                        onPick={pickCall(player.id, mark)}
                        hover
                      />
                    ))}
                  </div>
                  <span className={`text-right text-xs font-semibold tabular-nums ${mode === 'dim' ? 'text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-gray-100'}`}>
                    {player.player.min || '—'}
                  </span>
                  {fouls && (
                    <span className="flex justify-end">
                      <span className={`min-w-[18px] text-center text-xs leading-[18px] tabular-nums ${pf != null && pf >= 4 ? pfClass(pf) : mode === 'dim' ? 'font-semibold text-gray-500 dark:text-gray-400' : 'font-semibold text-gray-900 dark:text-gray-100'}`}>
                        {pf ?? '—'}
                      </span>
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        ))}

        {teamEvents.length > 0 && (
          <div>
            <p className="pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Team</p>
            <div data-testid="rotation-team-row" className={`${grid} -mx-2 h-[42px] rounded border-t border-gray-100 px-2 dark:border-gray-800`}>
              <span className="flex min-w-0 flex-col pl-[26px] leading-tight">
                <span className="truncate text-xs font-medium text-gray-900 dark:text-gray-100">{teamName(team)}</span>
                <span className="truncate text-[11px] text-gray-500 dark:text-gray-400">Not charged to a player</span>
              </span>
              <div className="relative" style={{ height: 36 }}>
                <div className="absolute inset-x-0 bottom-0">
                  <Track view={view} height={16} colors={colors} rotation={rotation} compact={false} bare>{null}</Track>
                </div>
                {teamMarks.map(mark => (
                  <Mark
                    key={mark.events[0].order}
                    group={mark}
                    tone={toneFor(mark.events, true, dark)}
                    layout={DESKTOP_MARK}
                    left={scale.left(mark.at)}
                    on={isOn(TEAM_ROW, mark)}
                    dim={false}
                    dark={dark}
                    label={`${teamName(team)}, ${callTitle(mark.events, teamEvents, true)}: ${callWhat(mark.events)}`}
                    onPick={pickCall(TEAM_ROW, mark)}
                    hover
                  />
                ))}
              </div>
              <span />
              <span className="text-right text-xs text-gray-500 dark:text-gray-400">—</span>
            </div>
          </div>
        )}
      </div>
      <Legend shared={shared} compact={false} merged={merged} />
    </>
  )
}

// ── phone ──

/** A tapped marker's call, under its row. */
function Callout({ call, onClose }: { call: CallView; onClose: () => void }) {
  return (
    <div
      aria-live="polite"
      data-testid="rotation-callout"
      className={`mx-1 mb-2.5 flex items-start gap-2 rounded-lg border py-2 pl-2.5 pr-0.5 text-xs text-gray-700 dark:text-gray-200 ${call.ejected ? 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/50' : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900'}`}
    >
      <Disc tone={call.tone} text={call.group.text} size={18} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold leading-snug" style={{ color: call.tone.text }}>{call.title}</p>
        <p className="mt-0.5 leading-snug tabular-nums">{call.what}</p>
        <p className={`mt-0.5 ${call.ejected ? 'font-bold text-red-800 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}>{call.after}</p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close call details"
        className="-my-2 grid h-10 w-10 shrink-0 place-items-center text-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:text-gray-400"
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 3l6 6M9 3l-6 6" /></svg>
      </button>
    </div>
  )
}

function PhoneBody({ shared, zoom, setZoom }: { shared: Shared; zoom: number; setZoom: (period: number) => void }) {
  const { rotation, rot, colors, cmp, picks, setPicks, mineIds, fouls, showFouls, setShowFouls, dark, side, team } = shared
  const [details, setDetails] = useState(false)
  const [call, setCall] = useState<{ side: Side; id: string; orders: number[] } | null>(null)
  const [pmOpen, setPmOpen] = useState(false)
  const [axisRef, trackWidth] = useTrackWidth(330)
  const now = rotation.live ? rotation.now : null
  const views = [gameView(rotation), ...Array.from({ length: rotation.periods }, (_, i) => periodView(i + 1))]
  const view = zoom === 0 ? views[0] : views[zoom] ?? views[0]
  const scale = makeScale(view)
  const { ticks } = axis(view, true)
  const n = cmp.picked.length
  const s = summary(shared)
  const sharedInView = cmp.shared.filter(x => scale.inView(x) > 0.5)
  const nowShown = now != null && now > view.w0 && now < view.w1
  const nowNote = now != null && nowShown && zoom !== 0 ? ` · now ${clockLabel(now).split(' ')[1]}` : ''
  const columns = `1.4fr repeat(${views.length - 1}, minmax(0, 1fr))`
  const lane = Boolean(fouls && showFouls)
  const layout = zoom === 0 ? PHONE_GAME_MARK : PHONE_PERIOD_MARK
  const laneH = lane ? layout.size + 4 + 18 : 18
  const activeCall = call && call.side === side ? call : null

  const rows = new Map(rot.players.map(player => {
    const { events, numbered } = callsOf(shared, player)
    return [player.id, { events, numbered, marks: lane ? rowMarks(events, numbered, view, trackWidth, layout) : [] }]
  }))
  const teamEvents = lane ? teamCalls(shared) : []
  const teamMarks = rowMarks(teamEvents, true, view, trackWidth, layout)
  const merged = [...rows.values()].some(row => row.marks.some(mark => mark.events.length > 1)) || teamMarks.some(mark => mark.events.length > 1)
  const isOn = (id: string, group: MarkGroup) => Boolean(activeCall && activeCall.id === id && group.events.some(event => activeCall.orders.includes(event.order)))
  const tap = (id: string, group: MarkGroup) => () => setCall(isOn(id, group) ? null : { side, id, orders: group.events.map(event => event.order) })

  const single = n === 1 ? cmp.picked[0] : null
  const foulFacts = single ? pickFouls(shared, single) : { text: '', alert: '' }
  const boxPm = single && !rotation.live ? boxPlusMinus(single.player.plus_minus) : null
  const pmDiffers = boxPm != null && boxPm !== s.pm

  const marks = (id: string, list: MarkGroup[], tone: (group: MarkGroup) => Tone, label: (group: MarkGroup) => string, dim: boolean) =>
    list.map(mark => (
      <Mark
        key={mark.events[0].order}
        group={mark}
        tone={tone(mark)}
        layout={layout}
        left={scale.left(mark.at)}
        on={isOn(id, mark)}
        dim={dim}
        dark={dark}
        label={label(mark)}
        onPick={tap(id, mark)}
        hover={false}
      />
    ))

  return (
    <>
      <div role="group" aria-label="Zoom the timeline" className="grid gap-[3px] rounded-[10px] bg-gray-100 p-[3px] dark:bg-gray-800" style={{ gridTemplateColumns: columns }}>
        {views.map((v, i) => {
          const pressed = i === zoom
          const disabled = now != null && i > 0 && v.w0 >= now
          return (
            <button
              key={v.label}
              type="button"
              onClick={() => setZoom(i)}
              disabled={disabled}
              aria-pressed={pressed}
              className={`min-h-10 rounded-lg text-[13px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:cursor-default disabled:opacity-45 ${pressed ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-950 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}
            >
              {v.label}
            </button>
          )
        })}
      </div>

      <div
        aria-live="polite"
        data-testid="rotation-summary"
        className="sticky top-[calc(var(--mr-hdr-h,0px)+8px)] z-[5] mt-2.5 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs text-gray-700 shadow-[0_2px_8px_rgba(14,23,38,0.08)] dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:shadow-[0_2px_8px_rgba(0,0,0,0.25)]"
      >
        {n === 0 ? (
          <p className="flex min-h-6 items-center gap-2 text-gray-500 dark:text-gray-400">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="2.5" /><path d="M5.5 8.2l1.8 1.8 3.4-3.6" /></svg>
            Tap players to see how long they {rotation.live ? 'have shared' : 'shared'} the floor.{lane ? ' Tap a marker for the call.' : ''}
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className={`min-w-0 truncate text-[11px] font-bold uppercase tracking-wide ${s.together ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-500 dark:text-gray-400'}`}>
                {s.together ? `Together · ${s.name}` : s.name}
              </span>
              <button
                type="button"
                onClick={() => setPicks([])}
                className="min-h-10 shrink-0 px-1 text-[13px] font-semibold text-indigo-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:text-indigo-300"
              >
                Clear
              </button>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mr-num text-[26px] font-bold leading-none tabular-nums text-gray-900 dark:text-gray-100">{s.total}</span>
              <b className={`text-[15px] tabular-nums ${pmClass(s.pm)}`}>{signed(s.pm)}</b>
              <button
                type="button"
                onClick={() => setDetails(!details)}
                aria-expanded={details}
                className="ml-auto inline-flex min-h-10 items-center gap-1 rounded-full border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              >
                Details
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={details ? { transform: 'rotate(180deg)' } : undefined}><path d="M4 6l4 4 4-4" /></svg>
              </button>
            </div>
            <p className="mt-1 text-gray-500 dark:text-gray-400">
              {s.together
                ? [`${s.count}${rotation.live ? ' so far' : ''}`, rotation.live ? s.nowNote : s.pct].filter(Boolean).join(' · ')
                : [`${rotation.live ? 'So far' : 'On the floor'} · ${s.count}`, foulFacts.text, s.nowNote].filter(Boolean).join(' · ')}
              {foulFacts.alert && <> · <b className="text-red-800 dark:text-red-400">{foulFacts.alert}</b></>}
            </p>
            {pmDiffers && (
              <p className="mt-0.5 tabular-nums">
                <span className="text-gray-500 dark:text-gray-400">+/- {signed(s.pm)} on the floor · </span>
                <PlusMinusNote boxPm={boxPm} open={pmOpen} setOpen={setPmOpen} />
              </p>
            )}
            {pmDiffers && pmOpen && <p data-testid="rotation-pm-note" className="mt-1 text-gray-500 dark:text-gray-400">{PM_NOTE}</p>}
            {details && (
              <div className="mt-2 border-t border-gray-200 pt-2 dark:border-gray-700">
                {n >= 2 && (
                  <div className="mb-2 flex flex-col gap-0.5 tabular-nums text-gray-500 dark:text-gray-400">
                    {s.shares.map(x => (
                      <span key={x.name}><b className="font-semibold text-gray-700 dark:text-gray-200">{x.name}</b> {x.own} {rotation.live ? 'so far' : 'on the floor'} · {x.pct} of it together</span>
                    ))}
                  </div>
                )}
                <StretchList shared={shared} label={n >= 2 ? 'Stretches on the floor together' : 'Stints'} compact />
                {n >= 2 && cmp.shared.length === 0 && <p className="text-gray-500 dark:text-gray-400">They were never on the floor at the same time.</p>}
              </div>
            )}
          </>
        )}
      </div>

      <div className="mt-3 px-1">
        <div ref={axisRef} className="relative" aria-hidden="true" style={{ height: zoom === 0 ? 30 : 14 }}>
          {zoom === 0 && view.periods.map(period => (
            <span
              key={period}
              className="absolute top-0 -translate-x-1/2 text-[11px] font-bold text-gray-700 dark:text-gray-200"
              style={{ left: scale.left((periodStart(period) + periodEnd(period)) / 2) }}
            >
              {periodName(period)}
            </span>
          ))}
          {ticks.map((tick, i) => (
            <span
              key={`${tick.at}-${i}`}
              className={`absolute text-[10px] tabular-nums ${tick.strong && zoom !== 0 ? 'font-semibold text-gray-700 dark:text-gray-200' : 'text-gray-500 dark:text-gray-400'} ${i === 0 ? '' : i === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`}
              style={{ left: scale.left(tick.at), top: zoom === 0 ? 17 : 0 }}
            >
              {tick.label}
            </span>
          ))}
          {nowShown && (
            <span className="absolute -bottom-[7px] -ml-1 h-0 w-0 border-x-4 border-t-[5px] border-x-transparent border-t-rose-600 dark:border-t-rose-400" style={{ left: scale.left(now!) }} />
          )}
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className="text-[10px] text-gray-500 dark:text-gray-400">
            {zoom === 0 ? 'Minutes left in each quarter' : `${view.label} · minutes left${nowNote}`}
          </p>
          {fouls && <FoulsToggle on={showFouls} set={setShowFouls} compact />}
        </div>
      </div>

      {n >= 2 && (
        <div className="mt-2 rounded-lg bg-emerald-50 px-1 py-2 dark:bg-emerald-950/60" data-testid="rotation-together">
          <div className="mb-1.5 flex min-w-0 items-baseline gap-1.5">
            <span className="text-[13px] font-bold text-emerald-700 dark:text-emerald-400">Together</span>
            <span className="min-w-0 flex-1 truncate text-xs text-gray-700 dark:text-gray-200">{s.name}</span>
            <span className="text-[13px] font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {zoom === 0 ? mmss(cmp.sharedSeconds) : `${mmss(sharedInView.reduce((sum, x) => sum + scale.inView(x), 0))} in ${view.label}`}
            </span>
          </div>
          <Track view={view} height={18} colors={colors} rotation={rotation} compact>
            {sharedInView.map(x => {
              const a = Math.max(x.start, view.w0)
              const b = Math.min(x.end, view.w1)
              return (
                <span
                  key={x.start}
                  className="absolute inset-y-0 flex min-w-[2px] items-center justify-center overflow-hidden whitespace-nowrap text-[10px] font-bold tabular-nums"
                  style={{ ...stintStyle(scale, a, b, colors.together, x.open && b === x.end), color: colors.togetherInk }}
                >
                  {(b - a) / scale.span >= 0.085 ? mmss(b - a) : ''}
                </span>
              )
            })}
          </Track>
        </div>
      )}

      {groupsOf(rot).map(group => (
        <div key={group.label}>
          <p className="px-1 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{group.label}</p>
          {group.players.map(player => {
            const picked = picks.includes(player.id)
            const mode = n === 0 ? 'all' : picked ? 'picked' : 'dim'
            const split = mode === 'picked' && n >= 2
            const base = mode === 'dim' ? colors.dim : split ? colors.solo : colors.bar
            const shown = player.stints.reduce((sum, x) => sum + scale.inView(x), 0)
            const mine = isMine(mineIds, player.id)
            const onCourt = rotation.live && player.player.on_court
            const row = rows.get(player.id)!
            const ejected = ejection(row.events)
            const pf = boxPf(player.player.pf)
            const tag = ejected ? 'Ejected' : pf != null && pf >= 6 ? 'Fouled out' : ''
            const activeGroup = row.marks.find(mark => isOn(player.id, mark))
            const toggle = () => togglePick(shared, player.id)
            return (
              <div
                key={player.id}
                data-testid="rotation-row"
                className={`rounded-md border-t border-gray-100 dark:border-gray-800 ${mine ? 'bg-blue-50 shadow-[inset_3px_0_0_0_#2563eb] dark:bg-blue-950' : picked ? 'bg-gray-50 dark:bg-gray-800/60' : ''}`}
              >
                <button
                  type="button"
                  onClick={toggle}
                  aria-pressed={picked}
                  aria-label={`${picked ? 'Remove' : 'Compare'} ${player.player.name}${onCourt ? ', on the court' : ''}, ${player.player.min || 0} minutes${rotation.live ? ' so far' : ''}${fouls && pf != null ? `, ${pf} personal ${pf === 1 ? 'foul' : 'fouls'}` : ''}${tag ? `, ${tag.toLowerCase()}` : ''}`}
                  className="flex w-full min-w-0 items-center gap-2 px-1 pt-[9px] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                >
                  <Check on={picked} color={colors.bar} size="md" />
                  <span className="w-[18px] shrink-0 text-right text-[11px] font-medium tabular-nums text-gray-500 dark:text-gray-400">{player.player.jersey}</span>
                  <span className={`min-w-0 truncate text-[13px] ${mode === 'dim' ? 'font-medium text-gray-500 dark:text-gray-400' : picked ? 'font-bold text-gray-900 dark:text-gray-100' : 'font-medium text-gray-900 dark:text-gray-100'}`}>
                    {player.player.name}
                  </span>
                  {onCourt && (
                    <span className={`inline-flex shrink-0 items-center gap-1 text-[10px] font-bold uppercase tracking-wide ${ON_COURT_MARK_TEXT_CLASS}`}>
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${ON_COURT_DOT_CLASS}`} />On
                    </span>
                  )}
                  {/* Fouled out shows as a red "6 PF"; an ejection gets the EJ tag, short enough to keep the name. */}
                  {fouls && ejected && <span aria-hidden="true" className="shrink-0 rounded-[3px] bg-red-800 px-1 text-[10px] font-bold leading-4 text-white dark:bg-red-400 dark:text-red-950">EJ</span>}
                  <span className="flex-1" />
                  <span className={`shrink-0 text-[13px] font-semibold tabular-nums ${mode === 'dim' || shown === 0 ? 'text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-gray-100'}`}>
                    {zoom === 0 ? (player.player.min || '—') : shown > 0 ? mmss(shown) : '—'}
                    {zoom === 0 && <span className="ml-[3px] text-[11px] font-medium text-gray-500 dark:text-gray-400">min</span>}
                  </span>
                  {fouls && pf != null && (
                    <span className={`min-w-[38px] shrink-0 text-center text-[11px] leading-[18px] tabular-nums ${pf >= 4 ? pfClass(pf) : 'font-medium text-gray-500 dark:text-gray-400'}`}>
                      {pf} PF
                    </span>
                  )}
                </button>
                {/* Tapping the bar picks the player too, as the name does. */}
                <div className="px-1 pb-2.5 pt-1.5" onClick={toggle}>
                  <div className="relative" style={{ height: laneH }}>
                    <div className="absolute inset-x-0 bottom-0">
                      <Track view={view} height={18} colors={colors} rotation={rotation} compact>
                        {player.stints.filter(x => scale.inView(x) > 0.5).map(stint => {
                          const a = Math.max(stint.start, view.w0)
                          const b = Math.min(stint.end, view.w1)
                          const segments = split ? sharedSegments(cmp.shared, a, b) : []
                          const label = !split && mode !== 'dim' && (b - a) / scale.span >= 0.085 ? mmss(b - a) : ''
                          return (
                            <span key={stint.start} className="absolute inset-y-0 min-w-[2px] overflow-hidden" style={stintStyle(scale, a, b, base, stint.open && b === stint.end)}>
                              {segments.map(seg => (
                                <span key={seg.left} className="absolute inset-y-0" style={{ left: seg.left, width: seg.width, background: colors.bar }} />
                              ))}
                              <span className="absolute inset-0 flex items-center justify-center overflow-hidden whitespace-nowrap text-[10px] font-semibold tabular-nums" style={{ color: colors.ink }}>
                                {label}
                              </span>
                            </span>
                          )
                        })}
                      </Track>
                    </div>
                    {marks(
                      player.id,
                      row.marks,
                      mark => toneFor(mark.events, row.numbered, dark),
                      mark => `${player.player.name}, ${callTitle(mark.events, row.events, row.numbered)}: ${callWhat(mark.events)}`,
                      mode === 'dim',
                    )}
                  </div>
                </div>
                {activeGroup && <Callout call={describeCall(activeGroup, row.events, row.numbered, player.stints, shared)} onClose={() => setCall(null)} />}
              </div>
            )
          })}
        </div>
      ))}

      {teamEvents.length > 0 && (() => {
        const activeGroup = teamMarks.find(mark => isOn(TEAM_ROW, mark))
        return (
          <div>
            <p className="px-1 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Team</p>
            <div data-testid="rotation-team-row" className="rounded-md border-t border-gray-100 dark:border-gray-800">
              <div className="flex min-h-[34px] items-center gap-2 px-1 pt-[9px]">
                <span className="w-[44px] shrink-0" />
                <span className="text-[13px] font-medium text-gray-900 dark:text-gray-100">{teamName(team)}</span>
                <span className="flex-1" />
                <span className="text-[11px] text-gray-500 dark:text-gray-400">not charged to a player</span>
              </div>
              <div className="px-1 pb-2.5 pt-1.5">
                <div className="relative" style={{ height: laneH }}>
                  <div className="absolute inset-x-0 bottom-0">
                    <Track view={view} height={18} colors={colors} rotation={rotation} compact bare>{null}</Track>
                  </div>
                  {marks(
                    TEAM_ROW,
                    teamMarks,
                    mark => toneFor(mark.events, true, dark),
                    mark => `${teamName(team)}, ${callTitle(mark.events, teamEvents, true)}: ${callWhat(mark.events)}`,
                    false,
                  )}
                </div>
              </div>
              {activeGroup && <Callout call={describeCall(activeGroup, teamEvents, true, [], shared)} onClose={() => setCall(null)} />}
            </div>
          </div>
        )
      })()}
      <Legend shared={shared} compact merged={merged} />
    </>
  )
}

// ── the card ──

/**
 * Collapsible "Rotation" card under a team's box: when each player was on the
 * floor, when each foul, technical and ejection happened, and how long any
 * players you pick shared the floor. Not rendered when the box has no usable
 * play-by-play.
 */
export default function RotationCard({ game, side, mineIds }: { game: GameBoxScore; side: Side; mineIds?: ReadonlySet<string> }) {
  const rotation = useMemo(() => buildRotation(game), [game])
  const allFouls = useMemo(() => buildFouls(game), [game])
  const [open, setOpen] = useState(readOpen)
  const [showFouls, setShowFoulsState] = useState(readFouls)
  const [picks, setPickMap] = useState<Record<Side, string[]>>({ away: [], home: [] })
  // A live game opens on the period being played.
  const [zoom, setZoom] = useState(() => (rotation?.live && rotation.now != null ? periodAt(rotation.now, true) : 0))
  const phone = usePhoneLayout()
  const dark = useIsDarkTheme()
  const bodyId = useId()
  const team = game[side]
  const colors = useMemo(() => palette(team.color, dark), [team.color, dark])
  const rot = rotation?.[side]
  const sidePicks = picks[side]
  const cmp = useMemo(() => (rot ? compare(rot, sidePicks) : { picked: [], shared: [], sharedSeconds: 0 }), [rot, sidePicks])

  if (!rotation || !rot || rot.players.length === 0) return null

  const toggle = () => {
    const next = !open
    setOpen(next)
    writeOpen(next)
  }
  const fouls = allFouls?.[side] ?? null
  const shared: Shared = {
    rotation,
    team,
    rot,
    side,
    colors,
    picks: sidePicks,
    setPicks: next => setPickMap(current => ({ ...current, [side]: next })),
    cmp,
    mineIds,
    dark,
    fouls,
    showFouls,
    setShowFouls: on => {
      setShowFoulsState(on)
      writeFouls(on)
    },
  }
  const onCourt = rot.players.filter(player => player.player.on_court).length
  const sub = phone
    ? rotation.live && rotation.now != null
      ? `${team.abbreviation} through ${clockLabel(rotation.now)} · ${onCourt} on the court`
      : `${team.abbreviation} stints${fouls ? ' and fouls' : ''} · tap players to compare`
    : `When each ${team.abbreviation} player was on the floor${fouls ? ', and when each foul, technical and ejection happened' : ''}. Pick players to see the minutes they shared.`

  return (
    <div className={`mt-4 border border-gray-200 dark:border-gray-700 ${phone ? 'rounded-xl' : 'overflow-hidden rounded-lg'}`} data-testid="rotation-card">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={bodyId}
        className={`flex min-h-14 w-full items-center text-left hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400 dark:hover:bg-gray-800 ${phone ? 'gap-2.5 rounded-xl px-3 py-2.5' : 'gap-3 px-4 py-2.5'} bg-gray-50 dark:bg-gray-800/70`}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-gray-500 transition-transform duration-150 dark:text-gray-400" style={open ? { transform: 'rotate(90deg)' } : undefined}>
          <path d="M6 3l5 5-5 5" />
        </svg>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={`${phone ? 'text-[15px]' : 'text-sm'} font-semibold text-gray-900 dark:text-gray-100`}>Rotation</span>
          <span className={`${phone ? 'text-xs' : 'text-[11px]'} text-gray-500 dark:text-gray-400`}>{sub}</span>
        </span>
        <span className={`${phone ? 'text-[13px]' : 'text-xs'} font-semibold text-indigo-600 dark:text-indigo-300`}>{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div id={bodyId} className={`border-t border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900 ${phone ? 'rounded-b-xl px-2 pb-3.5 pt-3' : 'px-4 pb-4 pt-3'}`}>
          {phone ? <PhoneBody shared={shared} zoom={zoom} setZoom={setZoom} /> : <DesktopBody shared={shared} />}
        </div>
      )}
    </div>
  )
}
