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

/** What an edited roster is measured against: its team's best players. A roster with no team has no "before". */
export function baselinePlayers(def: RosterDef, scored: ScoredPlayer[], size: number): ScoredPlayer[] | null {
  return def.teamId == null ? null : topOfTeam(scored, def.teamId, size)
}

type ResolvedById = (id: string) => ResolvedRoster

/**
 * Adds a player to one roster. A player cannot be on two teams, so he leaves
 * every roster of a different team: adding a rival's man to yours is a trade.
 * Rosters of the same team (two options side by side) and rosters with no team stay as they are.
 * With `replaceKey` he takes that player's place.
 */
export function addPlayerAcross(
  list: RosterDef[], resolvedOf: ResolvedById, targetId: string, player: ScoredPlayer, replaceKey: string | null = null,
): RosterDef[] {
  const target = list.find(def => def.id === targetId)
  if (!target) return list
  return list.map(def => {
    if (def.id === targetId) {
      const added = withPlayer(def, resolvedOf(def.id), player)
      // A straight swap: the new man in, the named one out, in one step.
      return replaceKey == null ? added : { ...added, members: (added.members ?? []).filter(m => m.key !== replaceKey) }
    }
    const otherTeam = def.teamId != null && target.teamId != null && def.teamId !== target.teamId
    const resolved = resolvedOf(def.id)
    if (!otherTeam || !resolved.players.some(p => p.key === player.key)) return def
    return withoutPlayer(def, resolved, player.key)
  })
}

/** Sends a player from one roster to another. */
export function movePlayer(list: RosterDef[], resolvedOf: ResolvedById, fromId: string, toId: string, player: ScoredPlayer): RosterDef[] {
  return list.map(def => {
    if (def.id === fromId) return withoutPlayer(def, resolvedOf(def.id), player.key)
    if (def.id === toId) return withPlayer(def, resolvedOf(def.id), player)
    return def
  })
}

export type RosterPreset = 'solo' | 'versus' | 'options'

/** The rosters a ready-made analysis starts from. */
export function presetRosters(preset: RosterPreset, teamId: number | null, rivalId: number | null = null): RosterDef[] {
  const team = (name?: string, id = teamId): RosterDef => ({ id: newRosterId(), teamId: id, members: id == null ? [] : null, ...(name ? { name } : {}) })
  if (preset === 'versus') return [team(), team(undefined, rivalId)]
  if (preset === 'options') return [team('Option 1'), team('Option 2')]
  return [team()]
}
