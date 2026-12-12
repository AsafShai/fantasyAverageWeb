export interface InjuryRecord {
  game: string;
  team: string;
  player: string;
  status: string;
  injury: string;
  last_update: string;
  game_time_utc?: string | null;
}

export interface InjuryNotification {
  type: 'status_change' | 'added' | 'removed';
  player: string;
  team: string;
  old_status?: string;
  new_status?: string;
  timestamp: string;
}

export interface StoredNotification extends InjuryNotification {
  id: string;
  received_at: string;
}

/** A player's injury badge for one day (GET /injuries/badges): the NBA report's
 *  status when his team has submitted it for that day's game, otherwise ESPN's. */
export interface InjuryBadgeInfo {
  player: string;
  /** The report's team name for source "report"; ESPN's abbreviation for "espn". */
  team: string;
  /** Full NBA team name (as the report spells it), for both sources; null for a free agent. */
  team_name?: string | null;
  status: string;
  source: 'report' | 'espn';
  injury: string;
  matchup?: string | null;
  game_time_utc?: string | null;
  report_time?: string | null;
  /** source "espn": why the report was not used (null for a free agent). */
  reason?: 'no_game' | 'not_submitted' | 'no_report' | null;
}

export interface InjuryBadgesResponse {
  date: string;
  badges: InjuryBadgeInfo[];
}
