export interface Team {
  team_id: number;
  team_name: string;
  /** ESPN's short fantasy-team code, when the teams list has one. */
  abbrev?: string | null;
}

export interface RankingStats {
  team: Team;
  fg_percentage: number;
  ft_percentage: number;
  three_pm: number;
  ast: number;
  reb: number;
  stl: number;
  blk: number;
  pts: number;
  gp: number;
  total_points: number;
  rank?: number;
  category_ranks?: Record<string, number>;
  /** Generic per-category values keyed by category code (e.g. "PTS", "TO") for
   * this league's actual scoring categories. Superset of the fixed fields above
   * for leagues scoring beyond the historical default 8. */
  stats?: Record<string, number>;
}

/** Tonight's live overlay state. Absent when the backend flag is off. */
export interface LiveBlock {
  active: boolean;
  period: number | null;
  /** The US day of the games being counted (YYYY-MM-DD); kept until ESPN goes official. */
  slate_date?: string | null;
  as_of: string | null;
  games_total: number;
  games_live: number;
  games_final: number;
  official_updated_at: string | null;
}

export interface LeagueRankings {
  live?: LiveBlock;
  averages_rankings: RankingStats[];
  totals_rankings: RankingStats[];
  categories: string[];
  last_updated: string;
  data_date?: string;
  date_range_start?: string;
  date_range_end?: string;
  actual_start_date?: string;
  actual_end_date?: string;
  /** Date range only: every team in the league, including any a
   * played-only request left out of the rankings. */
  league_team_count?: number;
}

export interface ShotChartStats {
  team: Team;
  fgm: number;
  fga: number;
  fg_percentage: number;
  ftm: number;
  fta: number;
  ft_percentage: number;
  gp: number;
}

export interface AverageStats {
  fg_percentage: number;
  ft_percentage: number;
  three_pm: number;
  ast: number;
  reb: number;
  stl: number;
  blk: number;
  pts: number;
  gp: number;
  /** See RankingStats.stats */
  stats?: Record<string, number>;
}

export interface TeamAverageStats extends AverageStats {
  team: Team;
}

export interface SlotUsage {
  games_used: number;
  cap: number;
  remaining: number;
}

/** What tonight changed for the team against this morning's official standings. Sent only while live. */
export interface TeamTonight {
  /** Games added to the averages tonight (finished games). */
  gp: number;
  /** Change in roto total points tonight. */
  points: number;
  /** Games added per slot tonight, games in progress included. */
  slots: Record<string, number>;
  /** Starters checked in to a game not final yet. */
  starters_live: number;
}

export interface TeamDetail {
  live?: LiveBlock;
  tonight?: TeamTonight;
  team: Team;
  espn_url: string;
  players?: Player[];
  shot_chart: ShotChartStats;
  raw_averages: TeamAverageStats;
  ranking_stats: RankingStats;
  category_ranks: Record<string, number>;
  slot_usage: Record<string, SlotUsage>;
  data_date?: string;
  actual_start?: string;
  actual_end?: string;
}

export interface LeagueSummary {
  live?: LiveBlock;
  total_teams: number;
  total_games_played: number;
  nba_avg_pace?: number;
  nba_game_days_left?: number;
  nba_game_days_elapsed?: number;
  category_leaders: Record<string, RankingStats>;
  league_averages: AverageStats;
  last_updated: string;
  data_date?: string;
  season_start?: string;
  trade_deadline?: string;
  /** When ESPN last updated the league stats (its nightly run), not when we fetched. */
  espn_updated_at?: string | null;
  /** While tonight is live: this morning's official league averages (marks the tiles tonight moved). */
  league_averages_official?: AverageStats;
}

export interface HeatmapData {
  live?: LiveBlock;
  teams: Team[];
  categories: string[];
  data: number[][];
  normalized_data: number[][];
  ranks_data?: number[][];
  data_date?: string;
  date_range_start?: string;
  date_range_end?: string;
  actual_start_date?: string;
  actual_end_date?: string;
  /** While tonight is live: games counted tonight per team, in `teams` order (GP "+N"). */
  gp_tonight?: number[];
}

export interface TeamShotStats {
  team: Team;
  fgm: number;
  fga: number;
  fg_percentage: number;
  ftm: number;
  fta: number;
  ft_percentage: number;
  gp: number;
}

export interface LeagueShotsData {
  shots: TeamShotStats[];
  last_updated: string;
  data_date?: string;
}

export interface PlayerStats {
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  fgm: number;
  fga: number;
  ftm: number;
  fta: number;
  fg_percentage: number;
  ft_percentage: number;
  three_pm: number;
  minutes: number;
  gp: number;
  /** Mean per-game USG% for the stats window (0–100). */
  usg_pct?: number | null;
  /** See RankingStats.stats */
  stats?: Record<string, number>;
}

/** Fixed, numeric PlayerStats fields — excludes the generic `stats` dict,
 * for call sites that index PlayerStats dynamically by key (sort columns,
 * comparison tables) where only a plain number makes sense. */
export type PlayerStatKey = Exclude<keyof PlayerStats, 'stats' | 'usg_pct'>

export interface Player {
  player_name: string;
  pro_team: string;
  positions: string[];
  stats: PlayerStats;
  team_id: number;
  status: "ONTEAM" | "FREEAGENT" | "WAIVERS";
  /** ESPN athlete id — used to open /player/:id */
  player_id?: number | null;
  injured?: boolean;
  fantasy_team_name?: string | null;
  season_rating?: number | null;
  last7_rating?: number | null;
  last15_rating?: number | null;
  last30_rating?: number | null;
  has_data?: boolean;
  /** status WAIVERS only: when he clears and becomes a free agent (UTC ISO). */
  waiver_clears_at?: string | null;
  /** Slot currently held in the fantasy lineup (PG, UTIL, BE, IR, ...); team detail only */
  lineup_slot?: string | null;
}

export interface PaginatedPlayers {
  players: Player[];
  total_count: number;
  page: number;
  limit: number;
  has_more: boolean;
  actual_start?: string;
  actual_end?: string;
  /** This league's actual scoring categories (see PlayerStats.stats). */
  categories?: string[];
  /** Subset of `categories` where a lower raw value scores better (e.g. "TO"). */
  reverse_categories?: string[];
}

export type ComparisonOperator = "eq" | "gt" | "lt" | "gte" | "lte";

export type TimePeriod = 'season' | 'last_night' | 'last_7' | 'last_15' | 'last_30' | 'custom';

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

export interface TeamPlayers {
  team_id: number;
  players: Player[];
  last_updated: string;
}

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

export interface TeamTimeSeriesPoint {
  date: string;
  team_id: number;
  team_name: string;
  rk_fg_pct?: number;
  rk_ft_pct?: number;
  rk_three_pm?: number;
  rk_reb?: number;
  rk_ast?: number;
  rk_stl?: number;
  rk_blk?: number;
  rk_pts?: number;
  rk_total?: number;
  /** Category -> rank, present only when the league scores categories with no
   *  rk_* field of their own. Null for a fixed-category league. */
  ranks?: Record<string, number> | null;
  gp?: number;
  fg_pct?: number;
  ft_pct?: number;
  three_pm?: number;
  reb?: number;
  ast?: number;
  stl?: number;
  blk?: number;
  pts?: number;
  /** Stat sources only (snapshot, averages): category code -> value, including
   *  categories with no column of their own. */
  values?: Record<string, number> | null;
}

export interface RankingsOverTimeResponse {
  live?: LiveBlock;
  data: TeamTimeSeriesPoint[];
  /** While tonight is live: one point per team for tonight, drawn dashed (never stored). */
  live_points?: TeamTimeSeriesPoint[];
  /** Stat sources only: the league's scored categories, in its order. */
  categories?: string[];
  /** Stat sources only: categories where a lower value is better (e.g. TO). */
  reverse_categories?: string[];
}

export interface DraftPick {
  pick: number;
  round: number;
  team_id: number;
  team_name: string;
  player_name: string;
  player_id?: number | null;
}

export interface DraftReport {
  picks: DraftPick[];
}

export interface NbaTeamInfo {
  team_id: string;
  abbreviation: string;
  team_name: string;
}

export interface ScheduleCalendarDay {
  date: string;
  slate_size: number;
  high_volume: boolean;
}

export interface ScheduleGame {
  game_id: string;
  date: string;
  opponent_id: number;
  opponent: string;
  opponent_abbreviation: string;
  is_home: boolean;
  rest_days: number | null;
  slate_size: number;
  high_volume: boolean;
}

/** An NBA team's current or next game, from /nba/next-games. */
export interface NextGame {
  game_id: string;
  /** NBA (Eastern) calendar day. */
  date: string;
  /** UTC; null until the time is announced. */
  start_time: string | null;
  opponent_abbreviation: string;
  is_home: boolean;
}

export interface NextGames {
  /** By NBA team code, as players carry it in pro_team. */
  teams: Partial<Record<string, NextGame>>;
}

/** Lineup slot (PG, UTIL, BE, IR, ...) of every rostered player, by player id. */
export interface LineupSlots {
  slots: Partial<Record<number, string>>;
}

/** A finished game with its final score, from /nba-teams/{id}/results. */
export interface TeamGameResult {
  game_id: string;
  /** NBA (Eastern) calendar day. */
  date: string;
  is_home: boolean;
  opponent_id: number;
  opponent_abbreviation: string;
  team_score: number;
  opponent_score: number;
  won: boolean;
}

export interface B2bLegSummary {
  date: string;
  opponent_abbreviation: string;
  won: boolean | null;
  player_played: boolean;
  player_minutes: number | null;
}

export interface B2bSetSummary {
  split: boolean;
  /** 1-based index among the team's completed B2Bs this season. */
  b2b_index: number;
  legs: B2bLegSummary[];
}

export interface TeamB2bRestPlayer {
  player_id: string;
  player_name: string;
  sat_once: number;
  participated: number;
  injury_status?: string | null;
  injury_source?: 'report' | 'espn' | null;
  detail?: string;
  /** True = split night (rested one game); false = played both legs. Chronological. */
  b2b_pattern?: boolean[];
  /** Team B2B # for each entry in b2b_pattern (not 1..n per player). */
  b2b_team_indices?: number[];
  b2b_sets?: B2bSetSummary[];
}

export interface TeamB2bRestResponse {
  team_id: number;
  season: string;
  team_b2b_count: number;
  /** Days until the next unfinished B2B's first leg; null if none left. */
  next_b2b_in_days?: number | null;
  players: TeamB2bRestPlayer[];
}

export interface ScheduleTeam {
  team_id: number;
  abbreviation: string;
  team_name: string;
  games: ScheduleGame[];
  monthly_games: Record<string, number>;
  total_games: number;
  b2b_count: number;
  high_volume_games: number;
  avg_rest_days: number | null;
}

export interface ScheduleResponse {
  season: string;
  high_volume_threshold: number;
  calendar_days: ScheduleCalendarDay[];
  teams: ScheduleTeam[];
  published_games_min: number;
  published_games_max: number;
}

export interface NbaInjury {
  status: string;
  /** "report": today's NBA injury report; "espn": ESPN's status (no report for his team today). */
  source?: 'report' | 'espn';
}

export interface DepthChartPlayer {
  id: string;
  display_name: string;
  short_name: string;
  injury?: NbaInjury | null;
}

export interface SiteAdp {
  adp: number | null;
  rank: number | null;
  ranking: number | null;
}

export interface ProviderMeta {
  key: string;
  label: string;
  has_adp: boolean;
  has_rankings: boolean;
  fetched_at: string | null;
  source_url: string | null;
  player_count: number;
  stale: boolean;
}

export interface LastYearStats {
  gp: number;
  fg_pct: number;
  ft_pct: number;
  fgm: number;
  fga: number;
  ftm: number;
  fta: number;
  ppg: number;
  rpg: number;
  apg: number;
  spg: number;
  bpg: number;
  three_pm: number;
}

export interface AdpPlayer {
  id: string;
  espn_id: number | null;
  name: string;
  team: string | null;
  team_abbr: string | null;
  photo_url: string | null;
  positions: string[];
  espn: SiteAdp;
  fantrax: SiteAdp;
  sleeper: SiteAdp;
  yahoo: SiteAdp;
  blend: number | null;
  blend_rank: number | null;
  spread: number | null;
  ranking_blend: number | null;
  ranking_blend_rank: number | null;
  ranking_spread: number | null;
  last_year?: LastYearStats | null;
  projection?: LastYearStats | null;
}

export interface AdpIndexPlayer {
  id: string;
  espn_id: number | null;
  name: string;
  team_abbr: string | null;
  positions: string[];
  blend: number | null;
  blend_rank: number | null;
  ranking_blend: number | null;
  ranking_blend_rank: number | null;
}

export interface AdpIndexResponse {
  season_label: string;
  updated_at: string;
  teams: string[];
  players: AdpIndexPlayer[];
  total: number;
}

export interface AdpResponse {
  season_label: string;
  updated_at: string;
  last_year_season?: string | null;
  projection_season?: string | null;
  sources: Record<string, string>;
  providers?: ProviderMeta[];
  players: AdpPlayer[];
  teams?: string[];
  total?: number;
  page?: number;
  page_size?: number;
  total_pages?: number;
  offset?: number;
}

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
export interface AdpMover {
  id: string;
  espn_id: number | null;
  name: string;
  team_abbr: string | null;
  photo_url: string | null;
  positions: string[];
  from_value: number | null;
  to_value: number | null;
  delta: number | null;
}

export interface AdpMoversSection {
  /** A site key, or "blend" for the Blend of the selected sites. */
  key: string;
  label: string;
  from_date: string | null;
  to_date: string | null;
  compared: number;
  risers: AdpMover[];
  fallers: AdpMover[];
  entered: AdpMover[];
  exited: AdpMover[];
  note: string | null;
}

export interface AdpSnapshotHistory {
  key: string;
  label: string;
  first_date: string | null;
  last_date: string | null;
  /** Days this site's data for the active metric changed (rankings: update dates). */
  change_dates: string[];
}

export type AdpMoversMode = "range" | "last_update";

export interface AdpMoversResponse {
  metric: AdpMetric;
  mode: AdpMoversMode;
  from_date: string | null;
  to_date: string | null;
  top: number | null;
  sections: AdpMoversSection[];
  history: AdpSnapshotHistory[];
}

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

export interface NbaPlayerBio {
  id: string;
  display_name: string;
  team: string;
  team_abbr: string;
  conference: string;
  division: string;
  position: string;
  photo_url: string | null;
  height: string | null;
  nationality: string | null;
  age: number | null;
  jersey_number: string | null;
}

export interface NbaPlayerStatsResponse {
  player_id: number;
  totals: PlayerStats;
  averages: PlayerStats;
  has_data: boolean;
  actual_start?: string | null;
  actual_end?: string | null;
}

/** One completed regular season, per-game averages (ESPN). Null = not reported. */
export interface PlayerSeasonLine {
  season: number;
  season_label: string;
  teams: string[];
  gp: number;
  gs: number;
  minutes: number | null;
  fgm: number | null;
  fga: number | null;
  fg_percentage: number | null;
  ftm: number | null;
  fta: number | null;
  ft_percentage: number | null;
  three_pm: number | null;
  three_pa: number | null;
  reb: number | null;
  ast: number | null;
  stl: number | null;
  blk: number | null;
  to: number | null;
  pts: number | null;
}

export interface PlayerSeasonHistoryResponse {
  player_id: number;
  seasons: PlayerSeasonLine[];
}

/** Who owned him on the night of the game. Same shape as the box score. */
export interface GameLogFantasy {
  fantasy_team: string | null;
  fantasy_team_name: string | null;
  lineup_slot: string | null;
  started: boolean | null;
}

export interface PlayerGameLogGame {
  game_id: string;
  season: string;
  game_date: string;
  opponent: string;
  is_home: boolean;
  team_pts: number | null;
  opp_pts: number | null;
  minutes: number;
  /** This game's usage rate. Null when he did not play or the team totals are missing. */
  usg?: number | null;
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  fg3m: number;
  fg3a: number;
  fgm: number;
  fga: number;
  ftm: number;
  fta: number;
  plus_minus: number;
  /** Missing when that night's roster could not be read. */
  fantasy?: GameLogFantasy | null;
  /** This game's numbers keyed by category code, as a box-score line carries them. Missing from an older server. */
  stats?: Record<string, number> | null;
}

export interface PlayerGameLogResponse {
  player_id: number;
  current_season: string;
  games: PlayerGameLogGame[];
  categories?: string[];
  reverse_categories?: string[];
}

export interface DepthChartPosition {
  abbreviation: string;
  display_name: string;
  players: DepthChartPlayer[];
}

export interface TeamDepthChart {
  team_id: string;
  team_name: string;
  team_abbreviation: string;
  team_logo: string;
  record: string;
  positions: DepthChartPosition[];
}

export interface DefRanks {
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  three_pm: number;
  fg_pct: number;
}

export interface DefValues {
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  three_pm: number;
  fg_pct: number;
}

export type ProjectionStatus = 'green' | 'amber' | 'red';

export interface ProjectionStats {
  pts: number;
  reb: number;
  ast: number;
  three_pm: number;
  stl: number;
  blk: number;
  fgm: number;
  fga: number;
  fg_pct: number;
  ftm: number;
  fta: number;
  ft_pct: number;
}

export interface Projection {
  default_minutes: number;
  status: ProjectionStatus;
  reason: string;
  stats: ProjectionStats | null;
}

export interface SurpriseReason {
  stat: string;
  value: number;
  avg: number | null;
  z: number;
}

export interface SurpriseRow {
  /** The night of this line (YYYY-MM-DD). */
  game_date: string;
  player_id: number;
  player_name: string;
  team_abbr: string;
  opponent_abbr: string;
  is_home: boolean;
  minutes: number;
  pts: number;
  reb: number;
  ast: number;
  fg3m: number;
  stl: number;
  blk: number;
  fgm: number;
  fga: number;
  ftm: number;
  fta: number;
  score: number;
  metric_z: number | null;
  metric_err: number | null;
  has_estimate: boolean
  /** Fantasy context that night: team abbrev (null = free agent), lineup slot, and
   * whether that slot counted (false = bench / IR; null when unknown). */
  fantasy_team: string | null
  /** The fantasy team's id that night, the stable key (a code or a name can change). */
  fantasy_team_id?: number | null
  /** The team's current full name ("Trust the process"); the code when unknown. */
  fantasy_team_name?: string | null
  lineup_slot: string | null
  started: boolean | null;
  reasons: SurpriseReason[];
  /** The server's own call at the default thresholds; '' when the row crosses neither bar. */
  verdict: 'good' | 'bad' | '';
}

export interface NightSurprises {
  /** The nightly's newest ledger row: which night it last handled and how
   * ('processed', 'no_games', ...); null before the first run. */
  latest_run: { game_date: string; status: string } | null
  game_date: string;
  games: number;
  players_played: number;
  players_scored: number;
  players_with_estimate: number;
  /** Server default thresholds; the page lets each viewer move them. */
  thresholds: { good: number; bad: number };
  /** Every scored row with score >= 0, best first (not pre-filtered). */
  good: SurpriseRow[];
  /** Every scored row with score < 0, worst first (not pre-filtered). */
  bad: SurpriseRow[];
  computed_at: string;
}

/** A range of nights: one row per player-night, on the same score bar as a night. */
export interface PeriodSurprises {
  start: string;
  end: string;
  nights: number;
  games: number;
  /** Player-nights in the range, and how many of them were scored. */
  players_played: number;
  players_scored: number;
  players_with_estimate: number;
  /** Every player-night at least this far from 0 is sent; the sliders start higher. */
  min_score: number;
  /** Server default thresholds, the same as a night's. */
  thresholds: { good: number; bad: number };
  /** Best first. */
  good: SurpriseRow[];
  /** Worst first. */
  bad: SurpriseRow[];
  computed_at: string;
}

export interface PlayerNextGameProjection {
  player_name: string;
  team: string;
  game_date: string | null;
  opponent: string | null;
  is_home: boolean;
  scheduled: boolean;
  default_minutes: number;
  status: ProjectionStatus;
  reason: string;
  stats: ProjectionStats | null;
}

export interface PlayerMatchup {
  player_name: string;
  pro_team: string;
  opponent: string;
  is_home: boolean;
  pace: number;
  league_avg_pace: number;
  positions: string[];
  def_ranks: DefRanks;
  def_values: DefValues;
  league_avg_def_values: DefValues;
  projection: Projection | null;
  game_date: string | null;
  on_depth_chart: boolean;
  injury_status: string | null;
  injury_source?: 'report' | 'espn' | null;
}

export interface PlayerStoreSummary {
  player_id: number;
  player_name: string;
  team_abbr: string;
  games_count: number;
  eligible: boolean;
}

export interface PlayersListResponse {
  players: PlayerStoreSummary[];
}

export interface PlayerStoreState {
  player_id: number;
  player_name: string;
  team_abbr: string;
  position: string;
  last_game_date: string | null;
  games_count: number;
  eligible: boolean;
  features: Record<string, number | null>;
}

export interface TeamSummary {
  team_id: number;
  team_abbr: string;
}

export interface TeamsListResponse {
  teams: TeamSummary[];
}

export interface TeamStoreState {
  team_id: number;
  team_abbr: string;
  own: Record<string, number | null>;
  allowed: Record<string, number | null>;
}

export interface MinutesMoverItem {
  player_id: number;
  player_name: string;
  pro_team: string;
  position: string;
  fantasy_status: string;
  games_last_15d: number;
  season_mpg: number;
  l5_mpg: number;
  delta_mpg: number;
  season_gp: number;
  window_gp: number;
  low_sample: boolean;
}

export interface MinutesResponse {
  items: MinutesMoverItem[];
  window_days: number;
  last_updated: string;
  // eligibility gates — a player needs both to be listed at all
  min_season_gp: number;
  min_window_gp: number;
}

export interface UsageRoleItem {
  player_id: number;
  player_name: string;
  pro_team: string;
  position: string;
  fantasy_status: string;
  games_last_15d: number;
  season_usg: number;
  l5_usg: number;
  delta_usg: number;
  season_mpg: number;
  l5_mpg: number;
  delta_mpg: number;
  season_gp: number;
  window_gp: number;
  role_badge: string | null;
}

export interface UsageResponse {
  items: UsageRoleItem[];
  window_days: number;
  last_updated: string;
  // eligibility gates — a player needs both to be listed at all
  min_season_gp: number;
  min_window_gp: number;
}

export type CountingCategory = 'PTS' | 'REB' | 'AST' | '3PM' | 'STL' | 'BLK' | 'TO';

/** One counting category for one player: window per-game average vs the
 * season's (window included). flagged = the change, up or down, reached the
 * category's min_delta. */
export interface CategoryStatItem {
  cat: CountingCategory;
  season_avg: number;
  window_avg: number;
  delta: number;
  flagged: boolean;
}

export interface CategoryMoverItem {
  player_id: number;
  player_name: string;
  pro_team: string;
  position: string;
  fantasy_status: string;
  games_last_15d: number;
  season_gp: number;
  window_gp: number;
  season_mpg: number;
  window_mpg: number;
  low_sample: boolean;
  stats: CategoryStatItem[];
}

export interface CategoryResponse {
  items: CategoryMoverItem[];
  window_days: number;
  last_updated: string;
  league_categories: CountingCategory[];
  reverse_categories: CountingCategory[];
  // eligibility gates
  min_season_gp: number;
  min_window_gp: number;
  min_delta: Partial<Record<CountingCategory, number>>;
}

export type RegressionStat = '3P%' | 'FT%' | 'FG%';

export interface RegressionStatItem {
  stat: RegressionStat;
  current_pct: number;
  baseline_pct: number;
  dev: number;
  attempts_per_game: number;
  drift_score: number;
  window_pct: number | null;
  window_attempts: number;
  z: number | null;
  // mode='season' only (absent or null in mode='form'); see trend_models.py
  made?: number | null;
  attempts?: number | null;
  /** luck test: dev in units of the spread luck gives for this many attempts */
  sigma?: number | null;
  /** FG%: baseline_pct is prior 2P% and 3P% on this season's mix of 2s and 3s */
  baseline_adjusted?: boolean;
  baseline_plain_pct?: number | null;
  /** FG%: eFG% minus expected eFG% (ESPN shots), eFG points */
  shot_making?: number | null;
  shot_making_sigma?: number | null;
  /** FG%: expected eFG% this season minus last (+ = easier shots) */
  xefg_change?: number | null;
}

/** 'season' compares this season to prior seasons; 'form' compares the recency
 * window to a baseline that excludes it. Same fields, different meanings — see
 * RegressionStatItem in backend/app/models/trend_models.py. */
export type RegressionMode = 'season' | 'form';

export interface RegressionPlayerGroup {
  player_id: number;
  player_name: string;
  pro_team: string;
  position: string;
  fantasy_status: string;
  games_last_15d: number;
  stats: RegressionStatItem[];
}

export interface RegressionResponse {
  items: RegressionPlayerGroup[];
  window_days: number;
  baseline_seasons: number;
  mode: RegressionMode;
  last_updated: string;
  // eligibility gates: min_season_attempts for mode='season', the other two for mode='form'
  min_season_attempts: Record<RegressionStat, number>;
  min_window_attempts: number;
  min_baseline_attempts: number;
  /** |sigma| under this is an ordinary luck swing */
  normal_range_sigma?: number;
  /** shot_making is filled (the ESPN shot tables exist) */
  shot_layer?: boolean;
}

// --- Shooting Breakdown (player page, Shooting tab) --------------------------

export type ShotZoneKey = 'rim' | 'smr' | 'lmr' | 'c3' | 'ab3';

export interface ShootingBaselineLine {
  baseline_seasons: number;
  pct: number | null;
  plain_pct: number | null;
  adjusted: boolean;
  attempts: number;
  enough: boolean;
  sigma: number | null;
  normal_low: number | null;
  normal_high: number | null;
}

export interface ShootingStatLine {
  stat: RegressionStat;
  made: number;
  attempts: number;
  pct: number | null;
  attempts_per_game: number;
  min_attempts: number;
  baselines: ShootingBaselineLine[];
}

/** made / attempts are [last season, this season]. */
export interface ShotTypeLine {
  kind: string;
  made: number[];
  attempts: number[];
  league_pct: number | null;
}

export interface ShotZoneLine {
  key: ShotZoneKey;
  made: number[];
  attempts: number[];
  league_pct: number | null;
  types: ShotTypeLine[];
}

export interface ShotQualityLine {
  season: string;
  attempts: number;
  efg: number | null;
  xefg: number | null;
  shot_making: number | null;
  shot_making_sigma: number | null;
}

/** Index 0 = last season, 1 = this season. */
export interface ShotLayer {
  seasons: string[];
  games: number[];
  zones: ShotZoneLine[];
  threes: ShotTypeLine[];
  quality: ShotQualityLine[];
  fg_last: number | null;
  fg_now: number | null;
  mix_effect: number | null;
  /** this season's shots as [x, y, made, three], ESPN feet; made and three are 0/1 */
  points: number[][];
}

export interface ShootingBreakdownResponse {
  player_id: number;
  player_name: string;
  season: string;
  as_of: string;
  games: number;
  normal_range_sigma: number;
  stats: ShootingStatLine[];
  shots: ShotLayer | null;
  /** the page's time frame and the dates it covers (inclusive); outside 'season',
   * games, stats and this season's side of shots cover only those dates */
  time_period?: TimePeriod;
  period_start?: string | null;
  period_end?: string | null;
}

export interface GameLogEntry {
  game_date: string;
  matchup: string;
  min: number;
  usg: number;
  fgm: number;
  fga: number;
  ftm: number;
  fta: number;
  fg3m: number;
  fg3a: number;
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
}

export interface GameLogResponse {
  player_id: number;
  player_name: string;
  season: string;
  window_days: number;
  window_start: string;
  season_gp: number;
  season_mpg: number;
  season_usg: number;
  season_pct: Partial<Record<RegressionStat, number>>;
  baseline_pct: Partial<Record<RegressionStat, number>>;
  league_pct: Partial<Record<RegressionStat, number>>;
  league_usg: number | null;
  baseline_seasons: number;
  games: GameLogEntry[];
}

export interface RankMover {
  team_id: number;
  team_name: string;
  category: string;
  delta: number;
}

/** One team's move since the previous stored night (see /league/rank-changes). */
export interface TeamRankChange {
  team_id: number;
  team_name: string;
  /** Places gained (positive) or lost (negative). */
  rank_delta: number | null;
  total_delta: number | null;
  /** Games played in the latest night. */
  gp_delta: number | null;
  /** Roto points gained or lost per category; unchanged categories may be 0. */
  categories: Record<string, number>;
  /** Totals mode only: how much of each counting stat the team added, in the stat's units (PTS +118). No FG%/FT%. */
  stat_deltas?: Record<string, number>;
}

export interface RankChanges {
  /** Present with the backend flag on; while `active`, the moves are tonight's vs this morning's official standings. */
  live?: LiveBlock;
  previous_period: number | null;
  latest_period: number | null;
  teams: TeamRankChange[];
}

export interface TeamRosterHealth {
  team_id: number;
  team_name: string;
  games_tonight: number;
  available_tonight: number;
  probable: number;
  questionable: number;
  doubtful: number;
  out: number;
}

export interface NightlyRun {
  game_date: string;
  rows: number;
  /** Ledger status for that night: processed, no_games, store_already_ingested, ... */
  status?: string;
}

/** GET /league/recap-night: the night the daily recap is about. */
export interface RecapNight {
  /** The newest night with every part in: all its games final and stored, its
   * Boom or Bust scored and the standings (ranking, riser, faller) holding it. */
  night: NightlyRun | null;
  /** The newest night in the nightly ledger: newer than `night` while that
   * night is still being finished. */
  newest: NightlyRun | null;
}

export interface TodayHub {
  slate_date: string | null;
  games_count: number;
  movers: RankMover[];
  roster_health: TeamRosterHealth[];
  last_nightly: NightlyRun | null;
  live?: LiveBlock;
  /** While tonight is live: movers vs this morning's official standings (the "Tonight" view). */
  tonight_movers?: RankMover[];
}

// Roster by day (team page, Daily mode): GET /teams/{id}/roster-day?date=
/** live: today, his game is in progress (only while the backend live flag is on; stats are the line so far). */
export type RosterDayStatus = 'played' | 'dnp' | 'scheduled' | 'no_game' | 'live'

/** The player's NBA game that day. Final games always; scheduled and live ones only with the backend live flag on. */
export interface RosterDayGame {
  status: 'scheduled' | 'live' | 'final'
  /** The scoreboard's short text: "Q3 4:12", "Halftime", "Final/OT". */
  detail: string
  start_time: string | null
  /** His team's score and the opponent's. */
  team_score: number | null
  opp_score: number | null
  won: boolean | null
}

export interface RosterDayStats {
  minutes: number
  fgm: number
  fga: number
  ftm: number
  fta: number
  three_pm: number
  reb: number
  ast: number
  stl: number
  blk: number
  pts: number
  to: number
}

export interface RosterDayPlayer {
  player_id: number
  player_name: string
  positions: string[]
  pro_team: string
  /** Slot at that day's lock: PG … UTIL, BE, IR. */
  lineup_slot: string
  opponent: string | null
  status: RosterDayStatus
  stats: RosterDayStats | null
  added: boolean
  dropped: boolean
  game?: RosterDayGame
}

export interface RosterDayMovePlayer {
  player_id: number
  name: string
  on_roster: boolean
}

export interface RosterDayMove {
  id: string
  kind: 'free_agent' | 'waiver' | 'trade'
  at: string
  added: RosterDayMovePlayer[]
  dropped: RosterDayMovePlayer[]
  after_lock: boolean
}

export interface RosterDay {
  /** Today only, while the backend live flag is on. */
  live?: LiveBlock
  team_id: number
  date: string
  scoring_period_id: number
  is_today: boolean
  has_games: boolean
  lock_at: string | null
  first_date: string
  last_date: string
  players: RosterDayPlayer[]
  moves: RosterDayMove[]
}
