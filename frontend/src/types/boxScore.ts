import type { components } from './generated/api'

type Schemas = components['schemas']

export type GameStatus = Schemas['GameBoxScore']['status']
export type BoxTeamSide = Schemas['BoxTeamSide']

/**
 * The betting lines before tip-off. Either is null when the sportsbook has none.
 * - `home_spread`: -7.5 when the home team is favored by 7.5.
 */
export type GameOdds = Schemas['GameOdds']

/**
 * - `odds`: Only before tip-off.
 * - `counts`: False for the NBA Cup final (and All-Star games): not in fantasy scoring.
 */
export type BoxScoreGame = Schemas['BoxScoreGame']
export type BoxScoreboard = Schemas['BoxScoreboard']

/**
 * The scoreboard with no date: the latest night a counting game tipped off on.
 * - `next_tip`: The next night's first tip (ESPN start time), or null when none is scheduled soon.
 */
export type CurrentNight = Schemas['CurrentNight']
export type NbaSeasonWindow = Schemas['NbaSeasonWindow']

/**
 * - `on_court`: True only while the game is live and this player is on the floor.
 * - `usg`: This game's usage rate, e.g. "24.6%". Blank when he did not play or the game has not
 *   tipped.
 */
export type BoxPlayerLine = Schemas['BoxPlayerLine']
export type BoxDidNotPlay = Schemas['BoxDidNotPlay']

/**
 * - `usg`: Unused on the team total. Present so the column shares the line's keys.
 */
export type BoxTeamTotals = Schemas['BoxTeamTotals']
export type BoxShooting = Schemas['BoxShooting']
export type BoxTeamBox = Schemas['BoxTeamBox']

/**
 * - `period`: 1–4 regulation, 5 the first overtime.
 * - `team_id`: ESPN team id of the side the play belongs to. Empty when it is the period itself.
 * - `athlete_ids`: ESPN ids of the players in the play (shooter, assister, sub in/out, ...).
 * - `wallclock`: ESPN UTC time the play happened. Empty when ESPN has none.
 */
export type BoxPlay = Schemas['BoxPlay']

/**
 * - `plays`: Chronological.
 */
export type GameBoxScore = Schemas['GameBoxScore']

/**
 * One non-DNP line of the slate, as the server sends it.
 * - `on_court`: True only while this player's game is live and he is on the floor.
 * - `played_seconds`: Confirmed playing time for a final line whose displayed MIN rounds to 0.
 * - `usg`: This game's usage rate, blank as in BoxPlayerLine.
 * - `stats`: The line's value per category code (PTS, FG%, TO, ...) plus MIN.
 * - `fantasy_team`: Fantasy team abbreviation on the night of the game; null = free agent.
 * - `started`: False = bench or IR; null when unrostered or slot unknown.
 */
export type SlateLine = Schemas['SlateLine']
export type FantasyNightContext = Schemas['FantasyNightContext']

/** A line with its Z: the Player Rankings value of that night (computed in
 * the browser by computePlayerRankings, see slateValues.ts). */
export interface SlatePlayerValue extends SlateLine {
  z: number
  /** Per-category Z against the same reference pool as the overall Z, when available. */
  categoryZ?: Record<string, number>
}

/**
 * - `complete`: Every game on the slate is final.
 * - `fantasy_players`: Every rostered player that night (including pre-tip), keyed by ESPN player
 *   id.
 */
export type SlateValues = Schemas['SlateValues']
