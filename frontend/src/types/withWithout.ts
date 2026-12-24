import type { components } from './generated/api'

type Schemas = components['schemas']

/** GET /api/nba/with-without/teams */
export type WithWithoutTeam = Schemas['WithWithoutTeam']
export type WithWithoutTeams = Schemas['WithWithoutTeams']
export type WithWithoutGame = Schemas['WithWithoutGame']

/** One game for one player: null = not on the team that day, 0 = on the team
 * and sat, numbers = played (in `line_fields` order). */
export type WithWithoutEntry = Schemas['WithWithoutPlayer']['lines'][number]

/**
 * - `approx`: Roster dates come from box scores only: start and end are approximate.
 */
export type WithWithoutPlayer = Schemas['WithWithoutPlayer']

/** GET /api/nba/with-without/{team_id} */
export type WithWithoutTeamSeason = Schemas['WithWithoutTeamSeason']
