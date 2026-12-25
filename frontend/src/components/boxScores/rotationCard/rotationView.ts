import type { CSSProperties } from 'react'
import { numbersMatch, callTitle, callWhat, callAfter, technicals, ejection, markText, type FoulEvent, type MarkGroup } from '../fouls'
import { FOUL_TONES, type Tone } from '../rotation.tones'
import {
  periodName,
  periodStart,
  periodEnd,
  periodLength,
  together,
  seconds,
  clockLabel,
  type Rotation,
  type Span,
  type PlayerRotation,
  type TeamRotation,
} from '../rotation'
import type { Shared } from './rotationText'
import type { BoxTeamBox } from '../../../types/boxScore'

/** What the Rotation card shows, without drawing it: the time axis, the picked players and the text of a call. */

/** One color per marker: an ejection wins, then the highest foul number, then technical. */
export function toneFor(group: readonly FoulEvent[], numbered: boolean, dark: boolean): Tone {
  const tones = FOUL_TONES[dark ? 'dark' : 'light']
  if (group.some(event => event.type === 'ejection' || event.flagrant === 2)) return tones.eject
  const fouls = group.filter(event => event.type === 'foul')
  if (fouls.length === 0) return tones.tech
  if (!numbered) return tones.foul
  const top = Math.max(...fouls.map(event => event.num))
  return top >= 6 ? tones.six : top === 5 ? tones.five : top === 4 ? tones.four : tones.foul
}

// ── formatting ──

export function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n)
}

export function lastName(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length > 2 && /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(parts[parts.length - 1])) return parts.slice(-2).join(' ')
  return parts[parts.length - 1] ?? name
}

// ── timeline geometry ──

export interface View {
  label: string
  w0: number
  w1: number
  /** Period numbers on show, for quarter labels. */
  periods: number[]
}

interface Tick { at: number; label: string; strong: boolean }
interface Line { at: number; faint?: boolean; half?: boolean }

export function gameView(rotation: Rotation): View {
  return { label: 'Game', w0: 0, w1: rotation.total, periods: Array.from({ length: rotation.periods }, (_, i) => i + 1) }
}

export function periodView(period: number): View {
  return { label: periodName(period), w0: periodStart(period), w1: periodEnd(period), periods: [period] }
}

/** Clock ticks, faint minute lines and period breaks for a view. */
export function axis(view: View, compact: boolean): { ticks: Tick[]; grid: Line[]; breaks: Line[] } {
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

export function makeScale(view: View) {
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

export interface Comparison {
  picked: PlayerRotation[]
  shared: Span[]
  sharedSeconds: number
}

export function compare(team: TeamRotation, picks: string[]): Comparison {
  const picked = picks.map(id => team.players.find(player => player.id === id)).filter((p): p is PlayerRotation => Boolean(p))
  const shared = picked.length >= 2 ? together(picked.map(player => player.stints)) : []
  return { picked, shared, sharedSeconds: seconds(shared) }
}

/** A player's calls, and whether their foul numbers agree with the box score's PF. */
export function callsOf(shared: Shared, player: PlayerRotation): { events: FoulEvent[]; numbered: boolean } {
  const events = shared.fouls?.players.get(player.id) ?? []
  return { events, numbered: numbersMatch(events, player.player.pf) }
}

export const TEAM_ROW = 'team'

/** Calls for the team's own row: team technicals, a coach's, and those of anyone with no stint. */
export function teamCalls(shared: Shared): FoulEvent[] {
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

export function teamName(team: BoxTeamBox): string {
  return `${team.abbreviation || team.name} team`
}

export interface CallView {
  group: MarkGroup
  tone: Tone
  title: string
  what: string
  after: string
  ejected: boolean
}

export function describeCall(group: MarkGroup, all: FoulEvent[], numbered: boolean, stints: Span[], shared: Shared): CallView {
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
export function boxPf(pf: string): number | null {
  const n = Number(pf)
  return pf.trim() !== '' && Number.isFinite(n) ? n : null
}

/** The box score's +/-, or null when it has none. */
export function boxPlusMinus(raw: string): number | null {
  const text = raw.trim().replace(/^\+/, '')
  const n = Number(text)
  return text !== '' && Number.isFinite(n) ? n : null
}

export const PM_NOTE = "The box score's +/- is ESPN's official number. This one adds up the score changes in the stints below, from the play-by-play, and the two can differ."

/** One pick's fouls for the summary: "2 PF · 2 technicals", and an ejection or foul-out. */
export function pickFouls(shared: Shared, player: PlayerRotation): { text: string; alert: string } {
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
export function teamFoulLine(shared: Shared): string {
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
export function stretchCalls(shared: Shared, x: Pick<Span, 'start' | 'end'>): { key: string; discs: { tone: Tone; text: string }[]; when: string }[] {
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

export function togglePick(shared: Shared, id: string) {
  const { picks, setPicks } = shared
  setPicks(picks.includes(id) ? picks.filter(x => x !== id) : [...picks, id])
}

/** One stint's bar. Picked players with company show the shared parts in full color. */
export function stintStyle(scale: ReturnType<typeof makeScale>, a: number, b: number, background: string, open: boolean): CSSProperties {
  return {
    left: scale.left(a),
    width: scale.width(b - a),
    background,
    borderRadius: open ? '3px 0 0 3px' : 3,
  }
}

export function sharedSegments(shared: Span[], a: number, b: number): { left: string; width: string }[] {
  const w = b - a
  return shared
    .filter(x => x.end > a && x.start < b)
    .map(x => {
      const xa = Math.max(x.start, a)
      const xb = Math.min(x.end, b)
      return { left: `${(((xa - a) / w) * 100).toFixed(2)}%`, width: `${(((xb - xa) / w) * 100).toFixed(2)}%` }
    })
}

export function groupsOf(rot: TeamRotation) {
  return [
    { label: 'Starters', players: rot.players.filter(player => player.starter) },
    { label: 'Bench', players: rot.players.filter(player => !player.starter) },
  ].filter(group => group.players.length > 0)
}

export function isMine(ids: ReadonlySet<string> | undefined, id: string) {
  return Boolean(ids && id && ids.has(id))
}
