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
