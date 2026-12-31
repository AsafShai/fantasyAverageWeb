// The API's types, under the names the app uses. They come from
// generated/api.ts, which `npm run api:types` writes from the backend's models:
// to change a field, change the model and run it again.
//
// Hand-written here, because the server does not define them:
// - what the app sends or picks (filters, query arguments, their options): the
//   server reads those as plain text;
// - TradeSuggestion*: no route in this backend serves them;
// - Narrow<...>: fields the server declares as plain text or a plain map, where
//   the app relies on the few values it really sends.
import type { components } from './generated/api'

type Schemas = components['schemas']

/** T with some fields declared more exactly than the server does. */
type Narrow<T, Fields> = Omit<T, keyof Fields> & Fields

/**
 * For the few types the app also builds itself (a player from a box-score line,
 * a team from the league activity): the listed fields may be left out. The
 * server always sends them.
 */
export type MayOmit<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>

/**
 * - `abbrev`: ESPN's short fantasy-team code, when the teams list has one.
 */
export type Team = MayOmit<Schemas['Team'], 'abbrev'>

/**
 * - `stats`: Generic per-category values keyed by category code (e.g. "PTS", "TO") for this
 *   league's actual scoring categories. Superset of the fixed fields above for leagues scoring
 *   beyond the historical default 8.
 */
export type RankingStats = Schemas['RankingStats']

/**
 * Tonight's live overlay state. Absent when the backend flag is off.
 * - `slate_date`: The US day of the games being counted (YYYY-MM-DD); kept until ESPN goes
 *   official.
 */
export type LiveBlock = Schemas['LiveBlock']

/**
 * - `league_team_count`: Date range only: every team in the league, including any a played-only
 *   request left out of the rankings.
 */
export type LeagueRankings = Schemas['LeagueRankings']
export type ShotChartStats = Schemas['ShotChartStats']

/**
 * - `stats`: See RankingStats.stats
 */
export type AverageStats = Schemas['AverageStats']
export type TeamAverageStats = Schemas['TeamAverageStats']
export type SlotUsage = Schemas['SlotUsage']

/**
 * What tonight changed for the team against this morning's official standings. Sent only while
 * live.
 * - `gp`: Games added to the averages tonight (finished games).
 * - `points`: Change in roto total points tonight.
 * - `slots`: Games added per slot tonight, games in progress included.
 * - `starters_live`: Starters checked in to a game not final yet.
 */
export type TeamTonight = Schemas['TeamTonight']
export type TeamDetail = Narrow<Schemas['TeamDetail'], { players: Player[] }>

/**
 * - `espn_updated_at`: When ESPN last updated the league stats (its nightly run), not when we
 *   fetched.
 * - `league_averages_official`: While tonight is live: this morning's official league averages
 *   (marks the tiles tonight moved).
 */
export type LeagueSummary = Schemas['LeagueSummary']

/**
 * - `gp_tonight`: While tonight is live: games counted tonight per team, in `teams` order (GP
 *   "+N").
 */
export type TeamShotStats = Schemas['TeamShotStats']
export type LeagueShotsData = Schemas['LeagueShotsData']

/**
 * - `usg_pct`: Mean per-game USG% for the stats window (0–100).
 * - `stats`: See RankingStats.stats
 */
export type PlayerStats = MayOmit<Schemas['PlayerStats'], 'usg_pct' | 'stats'>

/** Fixed, numeric PlayerStats fields — excludes the generic `stats` dict,
 * for call sites that index PlayerStats dynamically by key (sort columns,
 * comparison tables) where only a plain number makes sense. */
export type PlayerStatKey = Exclude<keyof PlayerStats, 'stats' | 'usg_pct'>

/**
 * - `player_id`: ESPN athlete id — used to open /player/:id
 * - `waiver_clears_at`: status WAIVERS only: when he clears and becomes a free agent (UTC ISO).
 * - `lineup_slot`: Slot currently held in the fantasy lineup (PG, UTIL, BE, IR, ...); team detail
 *   only
 */
export type Player = Narrow<
  MayOmit<
    Schemas['TeamRosterPlayer'],
    | 'player_id' | 'injured' | 'fantasy_team_name' | 'has_data' | 'waiver_clears_at' | 'lineup_slot'
    | 'season_rating' | 'last7_rating' | 'last15_rating' | 'last30_rating'
  >,
  { stats: PlayerStats; status: 'ONTEAM' | 'FREEAGENT' | 'WAIVERS' }
>

/**
 * - `categories`: This league's actual scoring categories (see PlayerStats.stats).
 * - `reverse_categories`: Subset of `categories` where a lower raw value scores better (e.g.
 *   "TO").
 */
export type PaginatedPlayers = Narrow<Schemas['PaginatedPlayers'], { players: Player[] }>

export type ComparisonOperator = "eq" | "gt" | "lt" | "gte" | "lte";

export type TimePeriod = Schemas['StatTimePeriod']

export interface CustomDateRange {
  start: string;
  end: string;
}

export interface StatFilter {
  stat: PlayerStatKey;
  operator: ComparisonOperator;
  value: number;
}

export interface PlayerFilters {
  search?: string;
  positions?: string[];
  status?: string[];
  team_id?: number | null;
  stat_filters?: StatFilter[];
}

export type TeamPlayers = Narrow<Schemas['app__models__team__TeamPlayers'], { players: Player[] }>

export interface TradeSuggestion {
  opponent_team: Team;
  players_to_give: Player[];
  players_to_receive: Player[];
  reasoning: string;
}

export interface TradeSuggestionsResponse {
  user_team: Team;
  trade_suggestions: TradeSuggestion[];
}

export type OverTimeSource = 'rankings_avg' | 'rankings_totals' | 'snapshot' | 'averages';

/**
 * - `ranks`: Category -> rank, present only when the league scores categories with no rk_* field
 *   of their own. Null for a fixed-category league.
 * - `values`: Stat sources only (snapshot, averages): category code -> value, including categories
 *   with no column of their own.
 */
export type TeamTimeSeriesPoint = Schemas['TeamTimeSeriesPoint']

/**
 * - `live_points`: While tonight is live: one point per team for tonight, drawn dashed (never
 *   stored).
 * - `categories`: Stat sources only: the league's scored categories, in its order.
 * - `reverse_categories`: Stat sources only: categories where a lower value is better (e.g. TO).
 */
export type RankingsOverTimeResponse = Schemas['RankingsOverTimeResponse']
export type DraftPick = Schemas['DraftPick']
export type DraftReport = Schemas['DraftReport']
export type NbaTeamInfo = Schemas['NbaTeamInfo']
export type ScheduleCalendarDay = Schemas['ScheduleCalendarDay']
export type ScheduleGame = Schemas['ScheduleGame']

/**
 * An NBA team's current or next game, from /nba/next-games.
 * - `date`: NBA (Eastern) calendar day.
 * - `start_time`: UTC; null until the time is announced.
 */
export type NextGame = Schemas['NextGame']

/**
 * - `teams`: By NBA team code, as players carry it in pro_team.
 */
export type NextGames = Narrow<Schemas['NextGames'], { teams: Partial<Record<string, NextGame>> }>

/** Lineup slot (PG, UTIL, BE, IR, ...) of every rostered player, by player id. */
export type LineupSlots = Narrow<Schemas['LineupSlots'], { slots: Partial<Record<number, string>> }>

/**
 * A finished game with its final score, from /nba-teams/{id}/results.
 * - `date`: NBA (Eastern) calendar day.
 */
export type TeamGameResult = Schemas['TeamGameResult']
export type B2bLegSummary = Schemas['B2bLegSummary']

/**
 * - `b2b_index`: 1-based index among the team's completed B2Bs this season.
 */
export type B2bSetSummary = Schemas['B2bSetSummary']

/**
 * - `b2b_pattern`: True = split night (rested one game); false = played both legs. Chronological.
 * - `b2b_team_indices`: Team B2B # for each entry in b2b_pattern (not 1..n per player).
 */
export type TeamB2bRestPlayer = Schemas['TeamB2bRestPlayer']

/**
 * - `next_b2b_in_days`: Days until the next unfinished B2B's first leg; null if none left.
 */
export type TeamB2bRestResponse = Schemas['TeamB2bRestResponse']
export type ScheduleTeam = Schemas['ScheduleTeam']
export type ScheduleResponse = Schemas['ScheduleResponse']

/**
 * - `source`: "report": today's NBA injury report; "espn": ESPN's status (no report for his team
 *   today).
 */
export type NbaInjury = Schemas['InjuryInfo']
export type DepthChartPlayer = Schemas['DepthChartPlayer']
export type SiteAdp = Schemas['SiteAdp']
export type ProviderMeta = Schemas['ProviderMeta']
export type LastYearStats = Schemas['LastYearStats']
export type AdpPlayer = Schemas['AdpPlayer']
export type AdpIndexPlayer = Schemas['AdpIndexPlayer']
export type AdpIndexResponse = Schemas['AdpIndexResponse']
export type AdpResponse = Schemas['AdpResponse']

export type AdpSite = "espn" | "fantrax" | "sleeper" | "yahoo";

/** Which of the two parallel data types a draft view is showing. */
export type AdpMetric = "adp" | "rank";

export interface AdpQueryArgs {
  page?: number;
  page_size?: number;
  sort?: string;
  sort_dir?: "asc" | "desc";
  q?: string;
  team?: string;
  pos?: string;
  ids?: string;
  ranked_only?: boolean;
  sites?: string;
  rank_sites?: string;
  metric?: AdpMetric;
  include_stats?: boolean;
}

export interface AdpIndexQueryArgs {
  sites?: string;
  rank_sites?: string;
  metric?: AdpMetric;
}

/** One player's change between two snapshots. `delta` > 0 means he moved up. */
export type AdpMover = Schemas['AdpMover']

/**
 * - `key`: A site key, or "blend" for the Blend of the selected sites.
 */
export type AdpMoversSection = Schemas['AdpMoversSection']

/**
 * - `change_dates`: Days this site's data for the active metric changed (rankings: update dates).
 */
export type AdpSnapshotHistory = Schemas['AdpSnapshotHistory']

export type AdpMoversMode = "range" | "last_update";

export type AdpMoversResponse = Narrow<Schemas['AdpMoversResponse'], { metric: AdpMetric; mode: AdpMoversMode }>

export interface AdpMoversQueryArgs {
  metric: AdpMetric;
  sites?: string;
  mode: AdpMoversMode;
  from_date?: string;
  to_date?: string;
  /** 0 = no depth filter. */
  top: number;
  limit?: number;
}

export type NbaPlayerBio = Schemas['NbaPlayerBio']
export type NbaPlayerStatsResponse = Schemas['NbaPlayerStatsResponse']

/** One completed regular season, per-game averages (ESPN). Null = not reported. */
export type PlayerSeasonLine = Schemas['PlayerSeasonLine']
export type PlayerSeasonHistoryResponse = Schemas['PlayerSeasonHistoryResponse']

/** Who owned him on the night of the game. Same shape as the box score. */
export type GameLogFantasy = Schemas['GameLogFantasy']

/**
 * - `usg`: This game's usage rate. Null when he did not play or the team totals are missing.
 * - `fantasy`: Null when that night's roster could not be read.
 * - `stats`: This game's numbers keyed by category code, as a box-score line carries them.
 */
export type PlayerGameLogGame = Schemas['PlayerGameLogGame']
export type PlayerGameLogResponse = Schemas['PlayerGameLogResponse']
export type DepthChartPosition = Schemas['DepthChartPosition']
export type TeamDepthChart = Schemas['TeamDepthChart']
export type DefRanks = Schemas['DefRanks']
export type DefValues = Schemas['DefValues']
export type ProjectionStatus = Schemas['Projection']['status']
export type ProjectionStats = Schemas['ProjectionStats']
export type Projection = Schemas['Projection']
export type TeamMinutesPlayer = Schemas['TeamMinutesPlayer']
export type SurpriseReason = Schemas['SurpriseReason']

/**
 * - `game_date`: The night of this line (YYYY-MM-DD).
 * - `fantasy_team`: Fantasy context that night: team abbrev (null = free agent), lineup slot, and
 *   whether that slot counted (false = bench / IR; null when unknown).
 * - `fantasy_team_id`: The fantasy team's id that night, the stable key (a code or a name can
 *   change).
 * - `fantasy_team_name`: The team's current full name ("Trust the process"); the code when
 *   unknown.
 * - `verdict`: The server's own call at the default thresholds; '' when the row crosses neither
 *   bar.
 */
export type SurpriseRow = Narrow<Schemas['SurpriseRow'], { verdict: 'good' | 'bad' | '' }>

/**
 * - `latest_run`: The nightly's newest ledger row: which night it last handled and how
 *   ('processed', 'no_games', ...); null before the first run.
 * - `thresholds`: Server default thresholds; the page lets each viewer move them.
 * - `good`: Every scored row with score >= 0, best first (not pre-filtered).
 * - `bad`: Every scored row with score < 0, worst first (not pre-filtered).
 */
export type NightSurprises = Narrow<Schemas['NightSurprises'], { good: SurpriseRow[]; bad: SurpriseRow[] }>

/**
 * A range of nights: one row per player-night, on the same score bar as a night.
 * - `players_played`: Player-nights in the range, and how many of them were scored.
 * - `min_score`: Every player-night at least this far from 0 is sent; the sliders start higher.
 * - `thresholds`: Server default thresholds, the same as a night's.
 * - `good`: Best first.
 * - `bad`: Worst first.
 */
export type PeriodSurprises = Narrow<Schemas['PeriodSurprises'], { good: SurpriseRow[]; bad: SurpriseRow[] }>
export type PlayerNextGameProjection = Schemas['PlayerNextGameProjection']
export type PlayerMatchup = Schemas['PlayerMatchupResponse']
export type PlayerStoreSummary = Schemas['PlayerStoreSummary']
export type PlayersListResponse = Schemas['PlayersListResponse']
export type PlayerStoreState = Schemas['PlayerStoreState']
export type TeamSummary = Schemas['TeamSummary']
export type TeamsListResponse = Schemas['TeamsListResponse']
export type TeamStoreState = Schemas['TeamStoreState']
export type MinutesMoverItem = Schemas['MinutesMoverItem']
/** - `min_season_gp`, `min_window_gp`: a player needs both to be listed at all. */
export type MinutesResponse = Schemas['MinutesResponse']
export type UsageRoleItem = Schemas['UsageRoleItem']
/** - `min_season_gp`, `min_window_gp`: a player needs both to be listed at all. */
export type UsageResponse = Schemas['UsageResponse']
export type CountingCategory = Schemas['CategoryStatItem']['cat']

/**
 * One counting category for one player: window per-game average vs the season's (window included).
 * flagged = the change, up or down, reached the category's min_delta.
 */
export type CategoryStatItem = Schemas['CategoryStatItem']
export type CategoryMoverItem = Schemas['CategoryMoverItem']
export type CategoryResponse = Narrow<Schemas['CategoryResponse'], {
  league_categories: CountingCategory[]
  reverse_categories: CountingCategory[]
  min_delta: Partial<Record<CountingCategory, number>>
}>
export type RegressionStat = Schemas['RegressionStatItem']['stat']

/**
 * From `made` on, mode='season' only (null in mode='form'); see trend_models.py.
 * - `sigma`: luck test: dev in units of the spread luck gives for this many attempts
 * - `baseline_adjusted`: FG%: baseline_pct is prior 2P% and 3P% on this season's mix of 2s and 3s
 * - `shot_making`: FG%: eFG% minus expected eFG% (ESPN shots), eFG points
 * - `xefg_change`: FG%: expected eFG% this season minus last (+ = easier shots)
 */
export type RegressionStatItem = Schemas['RegressionStatItem']

/** 'season' compares this season to prior seasons; 'form' compares the recency
 * window to a baseline that excludes it. Same fields, different meanings — see
 * RegressionStatItem in backend/app/models/trend_models.py. */
export type RegressionMode = Schemas['RegressionResponse']['mode']
export type RegressionPlayerGroup = Schemas['RegressionPlayerGroup']

/**
 * - `min_season_attempts`: the gate for mode='season'; the other two are for mode='form'.
 * - `normal_range_sigma`: |sigma| under this is an ordinary luck swing
 * - `shot_layer`: shot_making is filled (the ESPN shot tables exist)
 */
export type RegressionResponse = Schemas['RegressionResponse']

// --- Shooting Breakdown (player page, Shooting tab) --------------------------

export type ShotZoneKey = Schemas['ShotZoneLine']['key']
export type ShootingBaselineLine = Schemas['ShootingBaselineLine']
export type ShootingStatLine = Schemas['ShootingStatLine']

/** made / attempts are [last season, this season]. */
export type ShotTypeLine = Schemas['ShotTypeLine']
export type ShotZoneLine = Schemas['ShotZoneLine']
export type ShotQualityLine = Schemas['ShotQualityLine']

/**
 * Index 0 = last season, 1 = this season.
 * - `points`: this season's shots as [x, y, made, three], ESPN feet; made and three are 0/1
 */
export type ShotLayer = Schemas['ShotLayer']

/**
 * - `time_period`: the page's time frame and the dates it covers (inclusive); outside 'season',
 *   games, stats and this season's side of shots cover only those dates
 */
export type ShootingBreakdownResponse = Narrow<Schemas['ShootingBreakdownResponse'], { time_period: TimePeriod }>
export type GameLogEntry = Schemas['GameLogEntry']
export type GameLogResponse = Narrow<Schemas['GameLogResponse'], {
  season_pct: Partial<Record<RegressionStat, number>>
  baseline_pct: Partial<Record<RegressionStat, number>>
  league_pct: Partial<Record<RegressionStat, number>>
}>
export type RankMover = Schemas['RankMover']

/**
 * One team's move since the previous stored night (see /league/rank-changes).
 * - `rank_delta`: Places gained (positive) or lost (negative).
 * - `gp_delta`: Games played in the latest night.
 * - `categories`: Roto points gained or lost per category; unchanged categories may be 0.
 * - `stat_deltas`: Totals mode only: how much of each counting stat the team added, in the stat's
 *   units (PTS +118). No FG%/FT%.
 */
export type TeamRankChange = Schemas['TeamRankChange']

/**
 * - `live`: Present with the backend flag on; while `active`, the moves are tonight's vs this
 *   morning's official standings.
 */
export type RankChanges = Schemas['RankChanges']
export type TeamRosterHealth = Schemas['TeamRosterHealth']

/**
 * - `status`: Ledger status for that night: processed, no_games, store_already_ingested, ...
 */
export type NightlyRun = Schemas['NightlyRun']

/**
 * GET /league/recap-night: the night the daily recap is about.
 * - `night`: The newest night with every part in: all its games final and stored, its Boom or Bust
 *   scored and the standings (ranking, riser, faller) holding it.
 * - `newest`: The newest night in the nightly ledger: newer than `night` while that night is still
 *   being finished.
 */
export type RecapNight = Schemas['RecapNight']

/**
 * - `tonight_movers`: While tonight is live: movers vs this morning's official standings (the
 *   "Tonight" view).
 */
export type TodayHub = Schemas['TodayHub']

// Roster by day (team page, Daily mode): GET /teams/{id}/roster-day?date=
/** live: today, his game is in progress (only while the backend live flag is on; stats are the line so far). */
export type RosterDayStatus = Schemas['RosterDayPlayer']['status']

/**
 * The player's NBA game that day. Final games always; scheduled and live ones only with the
 * backend live flag on.
 * - `detail`: The scoreboard's short text: "Q3 4:12", "Halftime", "Final/OT".
 * - `team_score`: His team's score and the opponent's.
 */
export type RosterDayGame = Schemas['RosterDayGame']
export type RosterDayStats = Schemas['RosterDayStats']

/**
 * - `lineup_slot`: Slot at that day's lock: PG … UTIL, BE, IR.
 */
export type RosterDayPlayer = Schemas['RosterDayPlayer']
export type RosterDayMovePlayer = Schemas['RosterDayMovePlayer']
export type RosterDayMove = Schemas['RosterDayMove']

/**
 * - `live`: Today only, while the backend live flag is on.
 */
export type RosterDay = Schemas['RosterDay']

// The Team page's night strip: GET /teams/{id}/roster-nights
/** Past nights only, and only those the backend still has the roster of. */
export type RosterNights = Schemas['RosterNights']
