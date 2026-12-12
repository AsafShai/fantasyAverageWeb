import type { Player } from '../types/api'
import type { InjuryBadgeInfo } from '../types/injury'
import { normalizePlayerName } from './playerName'

/**
 * Injury semantics for hints match every other page: the shared injury badges
 * (`GET /injuries/badges`): the NBA report when the team submitted it for the
 * day, otherwise ESPN's status.
 */

/** Unhealthy statuses (excludes Available), the NBA report's and ESPN's. */
const INJURY_REPORT_UNHEALTHY = new Set(['out', 'doubtful', 'questionable', 'probable', 'day-to-day', 'suspended'])

/** Status by normalized player name, from the shared injury badges
 *  (NBA report when the team submitted it, otherwise ESPN). */
export function buildInjuryStatusByPlayerName(badges: Iterable<InjuryBadgeInfo>): Map<string, string> {
  const map = new Map<string, string>()
  for (const badge of badges) {
    if (!badge.status?.trim()) continue
    map.set(normalizePlayerName(badge.player), badge.status.trim())
  }
  return map
}

/** Where each status came from, by normalized player name. */
export function buildInjurySourceByPlayerName(badges: Iterable<InjuryBadgeInfo>): Map<string, 'report' | 'espn'> {
  const map = new Map<string, 'report' | 'espn'>()
  for (const badge of badges) map.set(normalizePlayerName(badge.player), badge.source)
  return map
}

export function injuryStatusForPlayer(
  player: Pick<Player, 'player_name'>,
  injuryByPlayerName: Map<string, string> | undefined,
): string | undefined {
  if (!injuryByPlayerName) return undefined
  return injuryByPlayerName.get(normalizePlayerName(player.player_name))
}

export function isInjuryReportUnhealthyStatus(status: string | null | undefined): boolean {
  if (!status?.trim()) return false
  return INJURY_REPORT_UNHEALTHY.has(status.trim().toLowerCase())
}

/** True when the player appears on the injury report with Out / Doubtful / Questionable / Probable. */
export function isPlayerInjuryReportUnhealthy(
  player: Pick<Player, 'player_name'>,
  injuryByPlayerName?: Map<string, string>,
): boolean {
  return isInjuryReportUnhealthyStatus(injuryStatusForPlayer(player, injuryByPlayerName))
}

/** Injury report lists the player as Out (excluded from “plays tonight” lineup hints). */
export function isPlayerOutOnInjuryReport(
  player: Pick<Player, 'player_name'>,
  injuryByPlayerName?: Map<string, string>,
): boolean {
  const status = injuryStatusForPlayer(player, injuryByPlayerName)
  return status?.trim().toLowerCase() === 'out'
}
