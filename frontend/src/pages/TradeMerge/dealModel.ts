/**
 * The merged Trade Analyzer's deal: any number of fantasy teams, plus the free
 * agents as one more lane. Every move is player · from · to. A pick-up comes
 * from FA; a drop goes to FA (waivers). Pure functions, so the page and its
 * tests share one set of rules.
 */

/** The Free agents lane. As a source it is a pick-up; as a destination, waivers. */
export const FA = -1

export type LaneId = number

export interface Move {
  /** playerKey of the player (id:… or name:…). */
  key: string
  from: LaneId
  /** null while he waits for a team to go to. */
  to: LaneId | null
}

export interface Deal {
  /** Fantasy teams in the deal, in the order they joined. */
  teams: number[]
  /** Free agents chosen as a lane, even before anyone moves. */
  faIn: boolean
  moves: Move[]
  /** Desktop: the team (or FA) shown in the left and right lists. */
  poolL: LaneId | null
  poolR: LaneId | null
  /** Desktop: a side list is in "choose who this team drops" mode. */
  dropAt: number | null
  /** The team that picks up the next free agent ticked. */
  faFor: number | null
}

export const EMPTY_DEAL: Deal = { teams: [], faIn: false, moves: [], poolL: null, poolR: null, dropAt: null, faFor: null }

export type PoolSide = 'L' | 'R'

/** The lane a player belongs to: his fantasy team, or FA. */
export const ownerLane = (player: { status: string; team_id: number }): LaneId =>
  (player.status === 'ONTEAM' && player.team_id > 0 ? player.team_id : FA)

/** A deal read back from storage, or the empty deal when it does not look like one. */
export function sanitizeDeal(raw: unknown): Deal {
  if (!raw || typeof raw !== 'object') return EMPTY_DEAL
  const d = raw as Partial<Deal>
  const lane = (v: unknown): LaneId | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const teams = Array.isArray(d.teams) ? d.teams.filter((t): t is number => typeof t === 'number' && t > 0) : []
  const moves = Array.isArray(d.moves)
    ? d.moves.filter((m): m is Move => !!m && typeof m.key === 'string' && typeof m.from === 'number' && (m.to === null || typeof m.to === 'number'))
    : []
  return {
    teams,
    faIn: d.faIn === true,
    moves,
    poolL: lane(d.poolL),
    poolR: lane(d.poolR),
    dropAt: lane(d.dropAt),
    faFor: lane(d.faFor),
  }
}

export const faShown = (deal: Deal) => deal.faIn || deal.moves.some(m => m.from === FA)

/** True when anyone is picked up or dropped. */
export const faInDeal = (deal: Deal) => deal.moves.some(m => m.from === FA || m.to === FA)

/** Where a player from `from` can go. */
export const destinations = (deal: Deal, from: LaneId): LaneId[] =>
  (from === FA ? [...deal.teams] : [...deal.teams.filter(t => t !== from), FA])

/** Default destination: a free agent to the team wanted (or the first team), anyone else to the first other team. */
export function defaultDestination(teams: number[], from: LaneId, want?: LaneId | null): LaneId | null {
  if (from === FA) return want != null && teams.includes(want) ? want : (teams.length ? teams[0] : null)
  const others = teams.filter(t => t !== from)
  return others.length ? others[0] : null
}

/**
 * Desktop: a player ticked in one side list goes to the team in the other list.
 * With Free agents on the other side, a team's player is dropped to waivers.
 */
export function sideDestination(deal: Deal, from: LaneId, phone: boolean): LaneId | null {
  if (phone) return null
  const other = deal.poolL === from ? deal.poolR : deal.poolR === from ? deal.poolL : null
  if (other == null || other === from) return null
  if (other === FA) return from === FA ? null : FA
  return deal.teams.includes(other) ? other : null
}

/** Keeps moves valid as teams change: a team that leaves takes its players back; a player sent to a team that left gets the default. */
export function settle(teams: number[], moves: Move[]): Move[] {
  return moves
    .filter(m => m.from === FA || teams.includes(m.from))
    .map(m => (m.to === FA || (m.to != null && teams.includes(m.to)) ? m : { ...m, to: defaultDestination(teams, m.from) }))
}

export const moveOf = (deal: Deal, key: string) => deal.moves.find(m => m.key === key)

export function removeMove(deal: Deal, key: string): Deal {
  return { ...deal, moves: deal.moves.filter(m => m.key !== key) }
}

export function setDestination(deal: Deal, key: string, to: LaneId): Deal {
  return { ...deal, moves: deal.moves.map(m => (m.key === key && m.from !== to ? { ...m, to } : m)) }
}

export function addTeam(deal: Deal, id: number): Deal {
  if (deal.teams.includes(id)) return deal
  const teams = [...deal.teams, id]
  return { ...deal, teams, moves: settle(teams, deal.moves) }
}

export function removeTeam(deal: Deal, id: number): Deal {
  const teams = deal.teams.filter(t => t !== id)
  return {
    ...deal,
    teams,
    poolL: deal.poolL === id ? null : deal.poolL,
    poolR: deal.poolR === id ? null : deal.poolR,
    dropAt: deal.dropAt === id ? null : deal.dropAt,
    faFor: deal.faFor === id ? null : deal.faFor,
    moves: settle(teams, deal.moves),
  }
}

/** Swaps a team in the deal for another; the old team's players leave the deal. */
export function swapTeam(deal: Deal, old: number, id: number): Deal {
  if (!id || old === id || deal.teams.includes(id)) return deal
  const teams = deal.teams.map(t => (t === old ? id : t))
  return {
    ...deal,
    teams,
    poolL: deal.poolL === old ? id : deal.poolL,
    poolR: deal.poolR === old ? id : deal.poolR,
    dropAt: deal.dropAt === old ? null : deal.dropAt,
    moves: settle(teams, deal.moves.filter(m => m.from !== old)),
  }
}

export const addFreeAgents = (deal: Deal): Deal => ({ ...deal, faIn: true })

export function removeFreeAgents(deal: Deal): Deal {
  return {
    ...deal,
    faIn: false,
    faFor: null,
    poolL: deal.poolL === FA ? null : deal.poolL,
    poolR: deal.poolR === FA ? null : deal.poolR,
    // Pick-ups leave the deal; drops to waivers stay on their team's card.
    moves: deal.moves.filter(m => m.from !== FA),
  }
}

/**
 * Desktop: a side list shows one team's roster, or the free agents. The team
 * joins the deal; the one it replaces leaves when none of its players move.
 */
export function setPool(deal: Deal, side: PoolSide, value: LaneId | null): Deal {
  const key = side === 'L' ? 'poolL' : 'poolR'
  const other = side === 'L' ? deal.poolR : deal.poolL
  const old = deal[key]
  if (value === old) return deal
  let teams = [...deal.teams]
  let faIn = deal.faIn
  if (old === FA) {
    if (other !== FA && !deal.moves.some(m => m.from === FA)) faIn = false
  } else if (old != null && old !== other && !deal.moves.some(m => m.from === old || m.to === old)) {
    teams = teams.filter(t => t !== old)
  }
  if (value === FA) faIn = true
  else if (value != null && !teams.includes(value)) teams = [...teams, value]
  return { ...deal, [key]: value, teams, faIn, dropAt: null, moves: settle(teams, deal.moves) }
}

/** What an inline list was opened for (phone): a team's own list, its drop list, or the free agents for one team. */
export interface PickContext {
  at: LaneId | 'ALL'
  drop?: boolean
  dest?: number | null
}

/**
 * Ticking a player: he leaves the deal if he is in it; otherwise his team joins
 * and he goes where the page sends him (see sideDestination / defaultDestination).
 */
export function tick(deal: Deal, key: string, owner: LaneId, opts: { phone: boolean; pick?: PickContext | null }): Deal {
  const { phone, pick } = opts
  if (deal.moves.some(m => m.key === key)) return removeMove(deal, key)
  if (owner !== FA && deal.dropAt === owner) {
    return { ...deal, moves: [...deal.moves, { key, from: owner, to: FA }], dropAt: null }
  }
  if (owner !== FA && pick?.drop && pick.at === owner) {
    return { ...deal, moves: [...deal.moves, { key, from: owner, to: FA }] }
  }
  if (owner === FA) {
    const want = pick?.dest ?? deal.faFor ?? sideDestination(deal, FA, phone)
    return { ...deal, faIn: true, moves: [...deal.moves, { key, from: FA, to: defaultDestination(deal.teams, FA, want) }] }
  }
  const teams = deal.teams.includes(owner) ? deal.teams : [...deal.teams, owner]
  // Desktop: a team whose only partner is the free agents drops the player to waivers.
  const toWaivers = !phone && faShown(deal) && !teams.some(t => t !== owner)
  const next = { ...deal, teams }
  const to = toWaivers ? FA : sideDestination(next, owner, phone)
  return { ...next, moves: settle(teams, [...deal.moves, { key, from: owner, to }]) }
}

export type DropZone = 'deal' | 'pool' | LaneId

/**
 * Desktop drag and drop. On a team card: he goes there (a free agent is picked
 * up by it); on the Free agents card: dropped to waivers; on the deal itself:
 * the same as ticking. His own card, or a side list, takes him out of the deal.
 */
export function dropOn(deal: Deal, zone: DropZone, key: string, owner: LaneId): Deal {
  const current = moveOf(deal, key)
  if (zone === 'pool' || zone === owner) return current ? removeMove(deal, key) : deal
  if (zone === 'deal') return current ? deal : tick(deal, key, owner, { phone: false })
  if (current) return setDestination(deal, key, zone)
  const teams = owner === FA || deal.teams.includes(owner) ? deal.teams : [...deal.teams, owner]
  return {
    ...deal,
    faIn: owner === FA ? true : deal.faIn,
    teams,
    moves: settle(teams, [...deal.moves, { key, from: owner, to: zone }]),
  }
}

/** Where a drop on the deal itself sends him, for the hint while dragging. */
export function dealDropTarget(deal: Deal, owner: LaneId): LaneId | null {
  if (owner === FA) return defaultDestination(deal.teams, FA, deal.faFor ?? sideDestination(deal, FA, false))
  const side = sideDestination(deal, owner, false)
  if (side != null) return side
  if (faShown(deal) && !deal.teams.some(t => t !== owner)) return FA
  return defaultDestination(deal.teams, owner)
}

/** Moves that have somewhere to go: a player who waits for a team does not count yet. */
export const activeMoves = (deal: Deal) => deal.moves.filter((m): m is Move & { to: LaneId } => m.to != null)

/** Players over or under the roster size after the deal: + over, − open spots. */
export function rosterChange(deal: Deal, teamId: number): number {
  const active = activeMoves(deal)
  return active.filter(m => m.to === teamId).length - active.filter(m => m.from === teamId).length
}

/** "2 teams · 3 players traded · 1 pick-up · 1 drop". */
export function dealSummary(deal: Deal): string {
  const active = activeMoves(deal)
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const traded = active.filter(m => m.from !== FA && m.to !== FA).length
  const pickups = active.filter(m => m.from === FA).length
  const drops = active.filter(m => m.to === FA).length
  const parts = [plural(deal.teams.length, 'team', 'teams'), plural(traded, 'player traded', 'players traded')]
  if (pickups) parts.push(plural(pickups, 'pick-up', 'pick-ups'))
  if (drops) parts.push(plural(drops, 'drop', 'drops'))
  const waiting = deal.moves.length - active.length
  if (waiting) parts.push(`${waiting} waiting`)
  return parts.join(' · ')
}

/** What other pages hand over ("Preview in Trade Analyzer", the player sheet): teams, and who each gives up. */
export interface DealStart {
  teamA: { team_id: number } | null
  teamB: { team_id: number } | null
  playersA: { player_id?: number | null; player_name: string }[]
  playersB: { player_id?: number | null; player_name: string }[]
  freeAgents?: { player_id?: number | null; player_name: string }[]
}

const startKey = (p: { player_id?: number | null; player_name: string }) =>
  (p.player_id != null ? `id:${p.player_id}` : `name:${p.player_name}`)

/** The deal a hand-over opens on: team A's players go to team B and back; free agents are picked up by team A. */
export function dealFromStart(start: DealStart): Deal {
  const a = start.teamA?.team_id ?? null
  const b = start.teamB?.team_id ?? null
  const teams = [a, b].filter((t): t is number => t != null && t > 0)
  const fas = start.freeAgents ?? []
  const moves: Move[] = [
    ...(a != null ? start.playersA.map(p => ({ key: startKey(p), from: a, to: b })) : []),
    ...(b != null ? start.playersB.map(p => ({ key: startKey(p), from: b, to: a })) : []),
    ...fas.map(p => ({ key: startKey(p), from: FA, to: a })),
  ]
  return {
    ...EMPTY_DEAL,
    teams,
    faIn: fas.length > 0,
    poolL: a,
    poolR: b ?? (fas.length ? FA : null),
    moves: settle(teams, moves),
  }
}
