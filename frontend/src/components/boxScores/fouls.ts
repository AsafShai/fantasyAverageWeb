/**
 * Fouls, technicals and ejections from the play-by-play, for the Rotation card.
 *
 * Pure functions only. ESPN logs each call as a row of text; the rules here
 * were checked against the official PF of every player in 66 games:
 * - "Offensive foul turnover" repeats a foul already logged on its own row.
 * - Free throw rows ("makes technical free throw") are not calls.
 * - Technicals are not personal fouls. Only unsportsmanlike ones count toward
 *   the two-technical ejection: not defensive 3 seconds, flopping or delay.
 * - A double technical charges one technical to each player it names.
 * - A technical with no player (delay of game, too many players, a coach)
 *   belongs to the team.
 * - Flagrant fouls are personal fouls.
 * - Ejections come from the "ejected" rows: the box score's ejected flag is
 *   not reliable.
 */
import type { BoxPlay, GameBoxScore } from '../../types/boxScore'
import { clockLabel, gameTime, mmss, type Side, type Span } from './rotation'

export type CallType = 'foul' | 'technical' | 'ejection'

export interface Call {
  type: CallType
  /** What was called: "Shooting foul", "Flagrant foul 1", "Double technical"... */
  what: string
  flagrant: 0 | 1 | 2
  /** A technical that counts toward the two-technical ejection. */
  counts: boolean
  /** One call charged to both players it names. */
  double: boolean
}

export interface FoulEvent {
  /** Game seconds, as in rotation.ts. */
  t: number
  /** Position in the game's plays, to keep same-clock calls in logged order. */
  order: number
  type: CallType
  what: string
  /** Personal foul number for the player (1-based); 0 for technicals and ejections. */
  num: number
  /** Technical number toward the ejection (1, 2); 0 for one that does not count. */
  tech: number
  flagrant: 0 | 1 | 2
  /** The other player in a double call, by name; '' otherwise. */
  other: string
  /** Who it was charged to: the player, or for a team call the coach named in it, if any. */
  who: string
  /** A call with no player in the box: delay of game, too many players, a coach. */
  team: boolean
  /** Marker text: "3", "5F", "T", "T2", "EJ". */
  mark: string
}

export interface TeamFouls {
  /** Calls by player id, in game order. */
  players: Map<string, FoulEvent[]>
  /** Calls with no player: delay of game, too many players, a coach or the bench. */
  team: FoulEvent[]
}

export type GameFouls = Record<Side, TeamFouls>

const FOUL_KINDS: [RegExp, string][] = [
  [/double personal/i, 'Double personal foul'],
  [/shooting/i, 'Shooting foul'],
  [/loose ball/i, 'Loose ball foul'],
  [/offensive|charge/i, 'Offensive foul'],
  [/take/i, 'Take foul'],
  [/away from (the )?play/i, 'Away-from-play foul'],
  [/clear path/i, 'Clear path foul'],
  [/inbound/i, 'Inbound foul'],
]

/** What a play-by-play row calls, or null when it is not a foul, technical or ejection. */
export function classifyCall(text: string): Call | null {
  const t = text.toLowerCase()
  if (/free throw/.test(t)) return null
  // "Offensive foul turnover" repeats the foul's own row; "3 second turnover" is a violation.
  if (/turnover/.test(t)) return null
  if (/\bejected\b/.test(t)) return { type: 'ejection', what: 'Ejected', flagrant: 0, counts: false, double: false }
  if (/technical|techfoul/.test(t)) {
    if (/double technical/.test(t)) return { type: 'technical', what: 'Double technical', flagrant: 0, counts: true, double: true }
    if (/3-second|3 second|three second/.test(t)) return { type: 'technical', what: 'Defensive 3 seconds technical', flagrant: 0, counts: false, double: false }
    if (/flop/.test(t)) return { type: 'technical', what: 'Flopping technical', flagrant: 0, counts: false, double: false }
    if (/delay/.test(t)) return { type: 'technical', what: 'Delay of game technical', flagrant: 0, counts: false, double: false }
    return { type: 'technical', what: 'Technical', flagrant: 0, counts: true, double: false }
  }
  if (/flagrant/.test(t)) {
    const two = /type 2|flagrant 2|flagrant foul 2|flagrant-2/.test(t)
    return { type: 'foul', what: two ? 'Flagrant foul 2' : 'Flagrant foul 1', flagrant: two ? 2 : 1, counts: false, double: false }
  }
  if (/\bfoul\b|\bcharge\b/.test(t)) {
    const kind = FOUL_KINDS.find(([re]) => re.test(t))
    return { type: 'foul', what: kind ? kind[1] : 'Personal foul', flagrant: 0, counts: false, double: Boolean(kind && kind[1] === 'Double personal foul') }
  }
  return null
}

/** The name a row starts with: "JJ Redick technical foul" → "JJ Redick". */
function leadingName(text: string, rest: RegExp): string {
  const match = new RegExp(`^(.+?)\\s+${rest.source}`, 'i').exec(text.trim())
  const name = match ? match[1].trim() : ''
  return /^(double|delay|team|technical)$/i.test(name) ? '' : name
}

/** For a call with no player in the box: what to say on the team's row, and who it names. */
function teamCall(text: string, call: Call): { what: string; who: string } {
  if (call.type === 'ejection') {
    const who = leadingName(text, /ejected/)
    return { what: who ? `${who} ejected` : 'Ejected', who }
  }
  if (/delay/i.test(text)) return { what: 'Delay of game technical', who: '' }
  if (/too many/i.test(text)) return { what: 'Too many players technical', who: '' }
  const who = leadingName(text, /technical/)
  if (who) return { what: `Technical on ${who}`, who }
  return { what: /technical foul/i.test(text) ? 'Technical on a coach or the bench' : 'Team technical', who: '' }
}

/** "Double technical foul: A and B" → the name that is not `name`. */
function doubleOther(text: string, name: string): string {
  const match = /double technical foul:\s*(.+?)\s+and\s+(.+)$/i.exec(text.trim())
  if (!match) return ''
  const [a, b] = [match[1].trim(), match[2].trim()]
  return a === name ? b : b === name ? a : ''
}

/**
 * Every player's calls in game order, numbered. Null when the box has no
 * play-by-play or its plays carry no player ids.
 */
export function buildFouls(game: GameBoxScore): GameFouls | null {
  const plays = game.plays ?? []
  if (plays.length === 0 || !plays.some(play => (play.athlete_ids?.length ?? 0) > 0)) return null
  const sideOf = new Map<string, Side>()
  const nameOf = new Map<string, string>()
  for (const side of ['away', 'home'] as const) {
    const box = game[side]
    for (const line of [...box.starters, ...box.bench, ...(box.did_not_play ?? [])]) {
      if (!line.player_id) continue
      sideOf.set(String(line.player_id), side)
      nameOf.set(String(line.player_id), line.name)
    }
  }
  const teamSide = (play: BoxPlay): Side | null =>
    play.team_id && play.team_id === game.away.team_id ? 'away' : play.team_id && play.team_id === game.home.team_id ? 'home' : null

  const out: GameFouls = {
    away: { players: new Map(), team: [] },
    home: { players: new Map(), team: [] },
  }
  const counters = new Map<string, { pf: number; tech: number }>()

  plays.forEach((play, order) => {
    if (play.period < 1) return
    const call = classifyCall(play.text)
    if (!call) return
    const t = gameTime(play.period, play.clock)
    const ids = (play.athlete_ids ?? []).filter(id => sideOf.has(id))
    const charged = call.double ? ids.slice(0, 2) : ids.slice(0, 1)
    if (charged.length === 0) {
      // No player in the box: a team call or a coach's, never a personal foul.
      const side = teamSide(play)
      if (!side || call.type === 'foul') return
      const { what, who } = teamCall(play.text, call)
      out[side].team.push({ t, order, type: call.type, what, num: 0, tech: 0, flagrant: 0, other: '', who, team: true, mark: call.type === 'ejection' ? 'EJ' : 'T' })
      return
    }
    for (const id of charged) {
      const side = sideOf.get(id)!
      const count = counters.get(id) ?? { pf: 0, tech: 0 }
      counters.set(id, count)
      const otherId = charged.find(x => x !== id)
      const who = nameOf.get(id) ?? ''
      const other = otherId ? nameOf.get(otherId) ?? '' : call.double ? doubleOther(play.text, who) : ''
      const base = { t, order, type: call.type, what: call.what, flagrant: call.flagrant, other, who, team: false }
      let event: FoulEvent
      if (call.type === 'foul') {
        count.pf += 1
        event = { ...base, num: count.pf, tech: 0, mark: `${count.pf}${call.flagrant ? 'F' : ''}` }
      } else if (call.type === 'technical') {
        if (call.counts) count.tech += 1
        const tech = call.counts ? count.tech : 0
        event = { ...base, num: 0, tech, mark: tech > 1 ? `T${tech}` : 'T' }
      } else {
        event = { ...base, num: 0, tech: 0, mark: 'EJ' }
      }
      const list = out[side].players.get(id) ?? []
      list.push(event)
      out[side].players.set(id, list)
    }
  })
  return out
}

/** Personal fouls among a player's calls. */
export function personalFouls(events: readonly FoulEvent[]): number {
  return events.filter(event => event.type === 'foul').length
}

/** Technicals among a player's calls, counted or not. */
export function technicals(events: readonly FoulEvent[]): number {
  return events.filter(event => event.type === 'technical').length
}

export function ejection(events: readonly FoulEvent[]): FoulEvent | undefined {
  return events.find(event => event.type === 'ejection')
}

/**
 * Whether the numbers on a player's fouls can be shown: the play-by-play's
 * count matches the box score's PF. When ESPN logs a call the official count
 * leaves out, the markers show without numbers rather than a wrong one.
 */
export function numbersMatch(events: readonly FoulEvent[], boxPf: string): boolean {
  const pf = Number(boxPf)
  if (boxPf.trim() === '' || !Number.isFinite(pf)) return true
  return personalFouls(events) === pf
}

/** Marker text for one call: unnumbered fouls show a dot. */
export function markText(event: FoulEvent, numbered: boolean): string {
  if (event.type !== 'foul' || numbered) return event.mark
  return event.flagrant ? 'F' : '•'
}

export interface MarkGroup {
  events: FoulEvent[]
  /** Game time the marker sits at: the middle of its calls. */
  at: number
  text: string
}

/**
 * Calls too close to tell apart on screen share one marker ("3·T2·EJ").
 * `width` is the track's width in pixels for `span` seconds from `w0`.
 */
export function groupMarks(
  events: readonly FoulEvent[],
  opts: { w0: number; span: number; width: number; charPx: number; minPx: number; numbered: boolean },
): MarkGroup[] {
  const { w0, span, width, charPx, minPx, numbered } = opts
  const text = (group: FoulEvent[]) => group.map(event => markText(event, numbered)).join('·')
  const px = (group: FoulEvent[]) => Math.max(minPx, text(group).length * charPx + 8)
  const x = (group: FoulEvent[]) => (((group[0].t + group[group.length - 1].t) / 2 - w0) / span) * width
  const groups = events.map(event => [event])
  for (let i = 0; i + 1 < groups.length;) {
    if (x(groups[i + 1]) - x(groups[i]) < (px(groups[i]) + px(groups[i + 1])) / 2 + 2) {
      groups.splice(i, 2, [...groups[i], ...groups[i + 1]])
      i = Math.max(0, i - 1)
    } else {
      i += 1
    }
  }
  return groups.map(group => ({ events: group, at: (group[0].t + group[group.length - 1].t) / 2, text: text(group) }))
}

/** Pixel width of a marker with this text, for keeping it inside the track. */
export function markWidth(text: string, charPx: number, minPx: number): number {
  return Math.max(minPx, text.length * charPx + 8)
}

// ── words ──

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function joinAnd(items: (string | number)[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** "Foul 5 of 6", "Fouls 4 and 5 of 5 + technical", "Technicals 1 and 2 · Ejected". */
export function callTitle(group: readonly FoulEvent[], allEvents: readonly FoulEvent[], numbered: boolean): string {
  const fouls = group.filter(event => event.type === 'foul')
  const techs = group.filter(event => event.type === 'technical')
  const total = personalFouls(allEvents)
  let foulPart = ''
  if (fouls.length > 0) {
    foulPart = numbered
      ? `${fouls.length > 1 ? 'fouls' : 'foul'} ${joinAnd(fouls.map(f => f.num))} of ${total}`
      : fouls.length > 1 ? `${fouls.length} fouls` : 'foul'
  }
  let techPart = ''
  const counted = techs.filter(event => event.tech > 0)
  if (techs.length > 0 && techs.every(event => event.team)) techPart = techs.length > 1 ? `${techs.length} team technicals` : 'team technical'
  else if (counted.length > 1) techPart = `technicals ${joinAnd(counted.map(event => event.tech))}`
  else if (techs.length > 1) techPart = `${techs.length} technicals`
  else if (techs.length === 1) techPart = techs[0].tech > 1 ? '2nd technical' : 'technical'
  const text = [foulPart, techPart].filter(Boolean).join(' + ')
  const ejected = group.some(event => event.type === 'ejection')
  if (!text) return ejected ? 'Ejected' : ''
  return `${capitalize(text)}${ejected ? ' · Ejected' : ''}`
}

/** What was called and when: "Loose ball foul + 2nd technical, Q4 1:03". */
export function callWhat(group: readonly FoulEvent[]): string {
  const byTime: { t: number; events: FoulEvent[] }[] = []
  for (const event of group) {
    if (event.type === 'ejection') continue
    const last = byTime[byTime.length - 1]
    if (last && last.t === event.t) last.events.push(event)
    else byTime.push({ t: event.t, events: [event] })
  }
  if (byTime.length === 0) return group.length > 0 ? clockLabel(group[0].t) : ''
  return byTime
    .map(({ t, events }) => {
      const techs = events.filter(event => event.type === 'technical')
      const parts = events.filter(event => event.type !== 'technical').map(event => event.what)
      const count = techs.length === 2 ? 'two' : String(techs.length)
      const named = techs.length > 1 && techs.every(event => event.team && event.who && event.who === techs[0].who)
      if (named) parts.push(`${count} technicals on ${techs[0].who}`)
      else if (techs.length > 1) parts.push(`${count} technicals`)
      else if (techs.length === 1) {
        const tech = techs[0]
        if (tech.other) parts.push(`double technical with ${tech.other}`)
        else if (tech.tech > 1) parts.push('2nd technical')
        else parts.push(tech.what === 'Technical' ? 'technical' : tech.what)
      }
      const fouls = events.filter(event => event.type === 'foul' && event.other)
      const withOther = fouls.length > 0 ? ` with ${fouls[0].other}` : ''
      return `${capitalize(parts.join(' + '))}${withOther}, ${clockLabel(t)}`
    })
    .join(' · ')
}

/** What happened next to the player: subbed out, fouled out, ejected... */
export function callAfter(group: readonly FoulEvent[], allEvents: readonly FoulEvent[], stints: readonly Span[], gameEnd: number): string {
  if (group.every(event => event.team)) {
    const ejected = group.find(event => event.type === 'ejection')
    return ejected ? ejected.what : 'Charged to the team, not a player'
  }
  if (group.some(event => event.type === 'ejection')) {
    const lastCall = group.filter(event => event.type !== 'ejection').pop()
    if (lastCall?.flagrant === 2) return 'Flagrant 2: automatic ejection'
    const counted = allEvents.filter(event => event.tech > 0 && event.t <= group[group.length - 1].t).length
    return counted >= 2 ? 'Second technical: automatic ejection' : 'Ejected'
  }
  const last = group[group.length - 1]
  if (last.type === 'foul' && last.num === 6) return 'Fouled out'
  const stint = stints.find(s => last.t >= s.start && last.t <= s.end)
  if (!stint) return 'Called while on the bench'
  if (stint.open) return 'Still on the floor'
  if (stint.end >= gameEnd - 0.05) return 'Played to the final buzzer'
  const later = stint.end - last.t
  return later < 1 ? 'Subbed out at that stoppage' : `Subbed out ${mmss(later)} later`
}
