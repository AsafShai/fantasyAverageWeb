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
  return reason ? `ESPN status · ${reason}` : 'ESPN status'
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

/** A badge from a status and its source as other endpoints carry them (depth
 *  chart, matchups, B2B rest), so they render the same as everywhere else. */
export function badgeFromStatus(
  player: string,
  status: string | null | undefined,
  source: 'report' | 'espn' | null | undefined,
): InjuryBadgeInfo | null {
  if (!status) return null
  return { player, team: '', status, source: source ?? 'report', injury: '' }
}
