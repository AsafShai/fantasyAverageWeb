import { topOfTeam, type ScoredPlayer } from './rosterMath'

export interface RosterMember {
  key: string
  name: string
}

/**
 * A roster on the page. `members` null means it follows its team's best
 * players for the chosen size and period; once edited it holds its own list.
 */
export interface RosterDef {
  id: string
  teamId: number | null
  name?: string
  members: RosterMember[] | null
}

export const MAX_ROSTERS = 4
export const ROSTER_LETTERS = ['A', 'B', 'C', 'D']

export interface ResolvedRoster {
  players: ScoredPlayer[]
  /** Picked players with no game in the period: listed, counted as nothing. */
  missing: RosterMember[]
  edited: boolean
}

export function resolveRoster(def: RosterDef, scored: ScoredPlayer[], size: number): ResolvedRoster {
  if (def.members == null) {
    return { players: def.teamId == null ? [] : topOfTeam(scored, def.teamId, size), missing: [], edited: false }
  }
  const byKey = new Map(scored.map(s => [s.key, s]))
  const players: ScoredPlayer[] = []
  const missing: RosterMember[] = []
  for (const member of def.members) {
    const found = byKey.get(member.key)
    if (found) players.push(found)
    else missing.push(member)
  }
  players.sort((a, b) => a.rank - b.rank)
  return { players, missing, edited: true }
}

const membersOf = (resolved: ResolvedRoster): RosterMember[] => [
  ...resolved.players.map(p => ({ key: p.key, name: p.player.player_name })),
  ...resolved.missing,
]

export function withPlayer(def: RosterDef, resolved: ResolvedRoster, player: ScoredPlayer): RosterDef {
  const members = membersOf(resolved)
  if (members.some(m => m.key === player.key)) return def
  return { ...def, members: [...members, { key: player.key, name: player.player.player_name }] }
}

export function withoutPlayer(def: RosterDef, resolved: ResolvedRoster, key: string): RosterDef {
  return { ...def, members: membersOf(resolved).filter(m => m.key !== key) }
}

export const newRosterId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** A copy to change: the same players, held as its own list from the start. */
export function copyOfRoster(def: RosterDef, resolved: ResolvedRoster, name: string): RosterDef {
  return { id: newRosterId(), teamId: def.teamId, name, members: membersOf(resolved) }
}
