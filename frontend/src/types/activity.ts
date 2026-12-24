import type { components } from './generated/api'

type Schemas = components['schemas']

// GET /api/league/activity

export type MoveKind = Schemas['ActivityMove']['kind']
export type StintExit = Schemas['PlayerStint']['exit']
export type ActivityTeam = Schemas['ActivityTeam']
export type ActivityPlayer = Schemas['ActivityPlayer']
export type ActivityMove = Schemas['ActivityMove']
export type PickedUpAfter = Schemas['PickedUpAfter']

/**
 * How a stint's per-game line ranks against the league over the same dates (z-scores the way
 * Player Rankings scores, top-300 reference pool).
 */
export type StintValue = Schemas['StintValue']
export type PlayerStint = Schemas['PlayerStint']
export type OpenRosterSpot = Schemas['OpenRosterSpot']
export type TradeSide = Schemas['TradeSide']
export type Trade = Schemas['Trade']
export type ReleasedPlayer = Schemas['ReleasedPlayer']

/**
 * One free-agent add or waiver claim, and how he did for that team until it traded or released him
 * (or to date).
 * - `from_team_id`: The last fantasy team he was on before this pickup.
 * - `now_team_id`: The fantasy team he is on now; null for a free agent.
 * - `rank`: Per-game place and z-score among all players over the same dates.
 */
export type Pickup = Schemas['Pickup']
export type PendingTradeSide = Schemas['PendingTradeSide']

/** A trade both teams accepted that is waiting out the league's review period. */
export type PendingTrade = Schemas['PendingTrade']

/**
 * - `current_pickups`: Open stints of players held since a free-agent or waiver pickup.
 * - `pickups`: Every pickup this season, oldest first per player.
 */
export type LeagueActivity = Schemas['LeagueActivity']
export type LatestMoves = Schemas['LatestMoves']

// GET /api/league/players/{id}/history

export type PlayerMoveKind = Schemas['PlayerHistoryMove']['kind']
export type TeamPlayers = Schemas['app__models__activity_models__TeamPlayers']

/**
 * - `team_id`: Team that got him (draft, add, waiver, trade) or released him (drop).
 * - `from_team_id`: Trade: the team that sent him.
 * - `swapped`: add/waiver: dropped for him. drop: added in his place.
 */
export type PlayerHistoryMove = Schemas['PlayerHistoryMove']
export type PlayerHistoryStint = Schemas['PlayerHistoryStint']

/**
 * - `usg`: Mean of his per-game USG% over these games.
 * - `usage_games`: Number of games with a known USG%.
 * - `z`: Per-game z against the league over the stretch's dates, as Player Rankings scores it.
 */
export type StintRoleLine = Schemas['StintRoleLine']
export type PlayerStintStats = Schemas['PlayerStintStats']
export type PlayerLeagueHistory = Schemas['PlayerLeagueHistory']
