export type GameStatus = 'scheduled' | 'live' | 'final'

export interface BoxTeamSide {
  team_id: string
  name: string
  short_name: string
  abbreviation: string
  logo: string
  color: string
  record: string
  score: number | null
  winner: boolean
}

export interface BoxScoreGame {
  game_id: string
  status: GameStatus
  status_detail: string
  start_time: string
  broadcast: string
  venue: string
  away: BoxTeamSide
  home: BoxTeamSide
  /** False for the NBA Cup final (and All-Star games): not in fantasy scoring. */
  counts?: boolean
}

export interface BoxScoreboard {
  date: string
  games: BoxScoreGame[]
}

/** The scoreboard with no date: the latest night a counting game tipped off on. */
export interface CurrentNight extends BoxScoreboard {
  /** The next night's first tip (ESPN start time), or null when none is scheduled soon. */
  next_tip: string | null
}

export interface NbaSeasonWindow {
  start: string
  end: string
}

export interface BoxPlayerLine {
  player_id: string
  name: string
  jersey: string
  position: string
  ejected: boolean
  /** True only while the game is live and this player is on the floor. */
  on_court: boolean
  min: string
  /** This game's usage rate, e.g. "24.6%". Blank when he did not play or the game has not tipped. */
  usg: string
  pts: string
  fg: string
  fg3: string
  ft: string
  reb: string
  ast: string
  tov: string
  stl: string
  blk: string
  oreb: string
  dreb: string
  pf: string
  plus_minus: string
}

export interface BoxDidNotPlay {
  player_id: string
  name: string
  jersey: string
  position: string
  reason: string
}

export interface BoxTeamTotals {
  min: string
  /** Unused on the team total. Present so the column shares the line's keys. */
  usg: string
  pts: string
  fg: string
  fg3: string
  ft: string
  reb: string
  ast: string
  tov: string
  stl: string
  blk: string
  oreb: string
  dreb: string
  pf: string
  plus_minus: string
}

export interface BoxShooting {
  fg_pct: string
  fg3_pct: string
  ft_pct: string
  points_in_paint: string
  fast_break_points: string
  turnover_points: string
  largest_lead: string
}

export interface BoxTeamBox extends BoxTeamSide {
  linescores: string[]
  starters: BoxPlayerLine[]
  bench: BoxPlayerLine[]
  did_not_play: BoxDidNotPlay[]
  totals: BoxTeamTotals
  shooting: BoxShooting
}

export interface BoxPlay {
  id: string
  /** 1–4 regulation, 5 the first overtime. */
  period: number
  clock: string
  text: string
  /** ESPN team id of the side the play belongs to. Empty when it is the period itself. */
  team_id: string
  scoring: boolean
  points: number
  away_score: number
  home_score: number
  kind: 'score' | 'sub' | 'period' | 'timeout' | 'play'
  /** ESPN ids of the players in the play (shooter, assister, sub in/out, ...).
   * Absent on a response cached before participants were parsed. */
  athlete_ids?: string[]
}

export interface GameBoxScore {
  game_id: string
  status: GameStatus
  status_detail: string
  start_time: string
  broadcast: string
  venue: string
  attendance?: number | null
  periods: string[]
  away: BoxTeamBox
  home: BoxTeamBox
  /** Chronological. Absent on a response cached before play-by-play was parsed. */
  plays?: BoxPlay[]
}

/** One non-DNP line of the slate, as the server sends it. */
export interface SlateLine {
  player_id: string
  name: string
  position: string
  team_abbr: string
  team_logo: string
  opponent_abbr: string
  is_home: boolean
  game_id: string
  game_status: GameStatus
  /** True only while this player's game is live and he is on the floor. */
  on_court?: boolean
  min: string
  /** Confirmed playing time for a final line whose displayed MIN rounds to 0. */
  played_seconds?: number
  pts: string
  reb: string
  ast: string
  stl: string
  blk: string
  tov: string
  fg: string
  fg3: string
  ft: string
  /** Full box-score display fields; absent on older slate responses. */
  usg?: string
  oreb?: string
  dreb?: string
  pf?: string
  plus_minus?: string
  /** The line's value per category code (PTS, FG%, TO, ...) plus MIN. */
  stats: Record<string, number>
  /** Fantasy team abbreviation on the night of the game; null = free agent. */
  fantasy_team: string | null
  fantasy_team_name: string | null
  lineup_slot: string | null
  /** False = bench or IR; null when unrostered or slot unknown. */
  started: boolean | null
}

export interface FantasyNightContext {
  fantasy_team: string | null
  fantasy_team_name?: string | null
  lineup_slot?: string | null
  started?: boolean | null
}

/** A line with its Z: the Player Rankings value of that night (computed in
 * the browser by computePlayerRankings, see slateValues.ts). */
export interface SlatePlayerValue extends SlateLine {
  z: number
  /** Per-category Z against the same reference pool as the overall Z, when available. */
  categoryZ?: Record<string, number>
}

export interface SlateValues {
  date: string
  /** Every game on the slate is final. */
  complete: boolean
  games_counted: number
  categories: string[]
  reverse_categories: string[]
  players: SlateLine[]
  /** Every rostered player that night (including pre-tip), keyed by ESPN player id. */
  fantasy_players?: Record<string, FantasyNightContext>
}
