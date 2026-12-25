import type { TeamRosterHealth } from '../types/api'

/** Roster health of the Today page, on desktop and phone. */

export type RosterHealthKey = 'team' | 'games_tonight' | 'available_tonight' | 'probable' | 'questionable' | 'doubtful' | 'out'

const by = (key: Exclude<RosterHealthKey, 'team'>) => (a: TeamRosterHealth, b: TeamRosterHealth) => a[key] - b[key]

export const ROSTER_HEALTH_ORDER: Record<RosterHealthKey, (a: TeamRosterHealth, b: TeamRosterHealth) => number> = {
  team: (a, b) => a.team_name.localeCompare(b.team_name),
  games_tonight: by('games_tonight'),
  available_tonight: by('available_tonight'),
  probable: by('probable'),
  questionable: by('questionable'),
  doubtful: by('doubtful'),
  out: by('out'),
}

export const rosterHealthTotals = (teams: TeamRosterHealth[]) => ({
  availableTotal: teams.reduce((sum, team) => sum + team.available_tonight, 0),
  outTotal: teams.reduce((sum, team) => sum + team.out, 0),
})
