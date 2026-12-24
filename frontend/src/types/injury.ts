import type { MayOmit } from './api'
import type { components } from './generated/api'

type Schemas = components['schemas']

export type InjuryRecord = Schemas['InjuryRecord']
export type InjuryNotification = Schemas['InjuryNotification']

export interface StoredNotification extends InjuryNotification {
  id: string;
  received_at: string;
}

/**
 * A player's injury badge for one day (GET /injuries/badges): the NBA report's status when his
 * team has submitted it for that day's game, otherwise ESPN's.
 * - `team`: The report's team name for source "report"; ESPN's abbreviation for "espn".
 * - `team_name`: Full NBA team name (as the report spells it), for both sources; null for a free
 *   agent.
 * - `reason`: source "espn": why the report was not used (null for a free agent).
 */
export type InjuryBadgeInfo = MayOmit<
  Schemas['InjuryBadge'],
  'team_name' | 'matchup' | 'game_time_utc' | 'report_time' | 'reason'
>
export type InjuryBadgesResponse = Schemas['InjuryBadgesResponse']
