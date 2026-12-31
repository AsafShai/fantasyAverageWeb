import type { InjuryBadgeInfo, InjuryRecord } from '../types/injury'
import { normalizePlayerName } from './playerName'

export function injuryRecordKey({ team, player }: Pick<InjuryRecord, 'team' | 'player'>): string {
  return `${team}|${player}`
}

/** Badges keyed by normalized player name. */
export function buildInjuryBadgeMap(badges: readonly InjuryBadgeInfo[] | undefined): Map<string, InjuryBadgeInfo> {
  const map = new Map<string, InjuryBadgeInfo>()
  for (const badge of badges ?? []) map.set(normalizePlayerName(badge.player), badge)
  return map
}

export function injuryBadgeFor(
  map: Map<string, InjuryBadgeInfo> | undefined,
  playerName: string | null | undefined,
): InjuryBadgeInfo | null {
  if (!map || !playerName) return null
  return map.get(normalizePlayerName(playerName)) ?? null
}

function reportTimeEt(iso: string | null | undefined): string | null {
  if (!iso) return null
  const when = new Date(iso)
  if (Number.isNaN(when.getTime())) return null
  return `${new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(when)} ET`
}

const ESPN_REASON: Record<string, string> = {
  no_game: 'no game, so no NBA report',
  not_submitted: "team's NBA report not in yet",
  no_report: 'no NBA report for this day yet',
}

/** Where the badge's status comes from, e.g. "NBA report 2:15 PM ET · BOS@NYK"
 *  or "ESPN status · no game, so no NBA report". */
export function injuryBadgeSourceLine(info: InjuryBadgeInfo): string {
  if (info.source === 'report') {
    const parts = ['NBA report', reportTimeEt(info.report_time)].filter(Boolean).join(' ')
    return info.matchup ? `${parts} · ${info.matchup}` : parts
  }
  const reason = info.reason ? ESPN_REASON[info.reason] : null
  const back = info.return_date ? `expected back ${shortDay(info.return_date)}` : null
  return ['ESPN status', reason, back].filter(Boolean).join(' · ')
}

/** "2026-12-27" -> "12/27". */
function shortDay(iso: string): string {
  const [, month, day] = iso.split('-')
  return `${Number(month)}/${Number(day)}`
}

/** ESPN Out and Day-To-Day: the statuses that carry a projected return day. */
export function isEspnReturnStatus(status: string | null | undefined, source?: string | null): boolean {
  if (source !== 'espn' || !status) return false
  const key = status.trim().toUpperCase().replace(/[\s-]+/g, '_')
  return key === 'OUT' || key === 'DAY_TO_DAY'
}

function ordinalDay(n: number): string {
  const tens = n % 100
  return `${n}${tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}

/** "2026-01-02" -> "Jan 2nd". */
export function formatReturnDay(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  const monthName = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day)))
  return `${monthName} ${ordinalDay(day)}`
}

function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`)
  const end = Date.parse(`${to}T00:00:00Z`)
  return Math.round((end - start) / 86_400_000)
}

/** Hint body for an ESPN Out / Day-To-Day badge. */
export function espnReturnBody(
  returnDate?: string | null,
  opts?: { today?: string; nextGameDate?: string | null },
): string {
  if (!returnDate) return 'ESPN has not listed a return date'
  const day = formatReturnDay(returnDate)
  if (opts?.nextGameDate && opts.nextGameDate === returnDate) return `Expected back ${day} (next game)`
  if (!opts?.today) return `Expected back ${day}`
  const days = daysBetween(opts.today, returnDate)
  if (days < 0) return `Expected back ${day}`
  if (days === 0) return `Expected back ${day} (today)`
  if (days === 1) return `Expected back ${day} (in 1 day)`
  return `Expected back ${day} (in ${days} days)`
}

/** Tooltip text: the source line plus the injury, when the report gives one. */
export function injuryBadgeTitle(info: InjuryBadgeInfo): string {
  const line = injuryBadgeSourceLine(info)
  return info.injury ? `${info.status}: ${info.injury}\n${line}` : `${info.status}\n${line}`
}

const SEVERITY: Record<string, number> = { Out: 0, Suspended: 1, 'Day-To-Day': 2 }

/** Badges, most serious first, then by name. */
export function sortEspnBadges(badges: InjuryBadgeInfo[]): InjuryBadgeInfo[] {
  return [...badges].sort((a, b) => (SEVERITY[a.status] ?? 5) - (SEVERITY[b.status] ?? 5) || a.player.localeCompare(b.player))
}

/** ESPN lists him on no NBA team (pro team FA). */
export function isNbaFreeAgent(b: InjuryBadgeInfo): boolean {
  const team = (b.team || '').trim().toUpperCase()
  return team === '' || team === 'FA' || !b.team_name
}

/** The status a slate row shows. On a later day ESPN's "Out" is today's: when
 *  ESPN expects him back by the game and the minutes take him as playing, the
 *  tag says so ("Back 12/27") instead of an Out that the numbers contradict. */
export function slateStatus(m: {
  injury_status?: string | null
  injury_source?: 'report' | 'espn' | null
  injury_return?: string | null
  projection?: { counted_out?: boolean } | null
}): string | null {
  const status = m.injury_status ?? null
  const plays = m.projection?.counted_out === false
  if (!status || !m.injury_return || m.injury_source !== 'espn' || !plays) return status
  if (status !== 'Out' && status !== 'Doubtful' && status !== 'Suspended') return status
  return `Back ${shortDay(m.injury_return)}`
}

/** A badge from a status and its source as other endpoints carry them (depth
 *  chart, matchups, B2B rest), so they render the same as everywhere else.
 *  `row` (a slate row) adds
 *  ESPN's expected return day and, where the status shown is not the one
 *  listed ("Back 12/27"), what ESPN lists today. */
export function badgeFromStatus(
  player: string,
  status: string | null | undefined,
  source: 'report' | 'espn' | null | undefined,
  row?: { injury_status?: string | null; injury_return?: string | null },
): InjuryBadgeInfo | null {
  if (!status) return null
  const listed = row?.injury_status && row.injury_status !== status ? `listed ${row.injury_status} today` : ''
  return { player, team: '', status, source: source ?? 'report', injury: listed, return_date: row?.injury_return ?? null }
}
