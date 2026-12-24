import type { Player, Team } from '../../../types/api'
import { effectiveRankingWeights, type RankingCategory } from '../../../utils/playerRankings'
import { orderCategories } from '../../../utils/statOrder'
import { tradeSideCategoryZs } from './tradeCategoryZ'
import type { TradeRankingContext } from './playerValues'

export interface DealSide {
  team: Team
  players: Player[]
}

export interface MultiDeal {
  teamA: Team | null
  teamB: Team | null
  playersA: Player[]
  playersB: Player[]
  extraTeams: Team[]
  extraPlayers: Record<number, Player[]>
  /** `${fromTeamId}:${playerId or name}` → destination team id. Set once a third team joins. */
  destinations: Record<string, number>
}

export interface TradeMove {
  player: Player
  fromTeamId: number
  toTeamId: number
}

export interface LedgerCategory {
  category: string
  loss: number | null
  gain: number | null
  net: number | null
}

export interface TeamLedger {
  team: Team
  leaving: { player: Player; toTeamId: number }[]
  getting: { player: Player; fromTeamId: number }[]
  categories: LedgerCategory[]
  /** Weighted average of the category nets. Null until both a loss and a gain exist. */
  netZ: number | null
}

export function playerMoveKey(fromTeamId: number, player: { player_id?: number | null; player_name: string }): string {
  return `${fromTeamId}:${player.player_id ?? player.player_name}`
}

export function dealTeams(deal: Pick<MultiDeal, 'teamA' | 'teamB' | 'extraTeams'>): Team[] {
  return [deal.teamA, deal.teamB, ...deal.extraTeams].filter((team): team is Team => team != null)
}

export function otherDealTeams(teams: Team[], fromTeamId: number): Team[] {
  return teams.filter(team => team.team_id !== fromTeamId)
}

const hasPlayer = (players: Player[], player: Player) =>
  players.some(current => current.player_name === player.player_name)

function withPlayer(players: Player[], player: Player): Player[] {
  return hasPlayer(players, player) ? players : [...players, player]
}

function withoutPlayer(players: Player[], player: Player): Player[] {
  return players.filter(current => current.player_name !== player.player_name)
}

function sidePlayers(deal: MultiDeal, teamId: number): Player[] {
  if (deal.teamA?.team_id === teamId) return deal.playersA
  if (deal.teamB?.team_id === teamId) return deal.playersB
  return deal.extraPlayers[teamId] ?? []
}

function writeSide(deal: MultiDeal, teamId: number, players: Player[]): MultiDeal {
  if (deal.teamA?.team_id === teamId) return { ...deal, playersA: players }
  if (deal.teamB?.team_id === teamId) return { ...deal, playersB: players }
  return { ...deal, extraPlayers: { ...deal.extraPlayers, [teamId]: players } }
}

/** Teams already chosen, so Add a team does not offer them again. */
export function teamsAvailableToAdd(all: Team[], deal: Pick<MultiDeal, 'teamA' | 'teamB' | 'extraTeams'>): Team[] {
  const taken = new Set(dealTeams(deal).map(team => team.team_id))
  return all.filter(team => !taken.has(team.team_id))
}

export function addExtraTeam(deal: MultiDeal, team: Team): MultiDeal {
  if (!deal.teamA || !deal.teamB) return deal
  if (dealTeams(deal).some(current => current.team_id === team.team_id)) return deal
  const destinations = { ...deal.destinations }
  if (deal.extraTeams.length === 0) {
    for (const player of deal.playersA) destinations[playerMoveKey(deal.teamA.team_id, player)] = deal.teamB.team_id
    for (const player of deal.playersB) destinations[playerMoveKey(deal.teamB.team_id, player)] = deal.teamA.team_id
  }
  return { ...deal, extraTeams: [...deal.extraTeams, team], destinations }
}

function retargetOrDrop(players: Player[], fromTeamId: number, removedTeamId: number, remaining: Team[], destinations: Record<string, number>): Player[] {
  const kept: Player[] = []
  for (const player of players) {
    const key = playerMoveKey(fromTeamId, player)
    if (destinations[key] !== removedTeamId) {
      kept.push(player)
      continue
    }
    const others = otherDealTeams(remaining, fromTeamId)
    if (others.length === 1) {
      destinations[key] = others[0].team_id
      kept.push(player)
    } else {
      delete destinations[key]
    }
  }
  return kept
}

/** Swap an extra team for another. Its players leave, and anyone sent there is retargeted. */
export function replaceExtraTeam(deal: MultiDeal, fromId: number, team: Team): MultiDeal {
  if (fromId === team.team_id) return deal
  if (dealTeams(deal).some(current => current.team_id === team.team_id)) return deal
  const index = deal.extraTeams.findIndex(current => current.team_id === fromId)
  if (index < 0) return deal
  const removed = removeExtraTeam(deal, fromId)
  const extraTeams = [...removed.extraTeams]
  extraTeams.splice(index, 0, team)
  return { ...removed, extraTeams }
}

/** Drop the extra team and anyone on its roster. Players who were going there
 * move to the only other team left, or leave the deal when several remain. */
export function removeExtraTeam(deal: MultiDeal, teamId: number): MultiDeal {
  const extraTeams = deal.extraTeams.filter(team => team.team_id !== teamId)
  const extraPlayers = { ...deal.extraPlayers }
  delete extraPlayers[teamId]
  const destinations = { ...deal.destinations }
  for (const key of Object.keys(destinations)) {
    if (key.startsWith(`${teamId}:`)) delete destinations[key]
  }
  const remaining = [deal.teamA, deal.teamB, ...extraTeams].filter((team): team is Team => team != null)
  const next: MultiDeal = { ...deal, extraTeams, extraPlayers, destinations }
  if (deal.teamA) next.playersA = retargetOrDrop(deal.playersA, deal.teamA.team_id, teamId, remaining, destinations)
  if (deal.teamB) next.playersB = retargetOrDrop(deal.playersB, deal.teamB.team_id, teamId, remaining, destinations)
  for (const team of extraTeams) {
    next.extraPlayers[team.team_id] = retargetOrDrop(extraPlayers[team.team_id] ?? [], team.team_id, teamId, remaining, destinations)
  }
  return next
}

/** Add a player. With three or more teams he is not added until a real destination is chosen. */
export function selectPlayer(deal: MultiDeal, fromTeamId: number, player: Player, destinationTeamId?: number): MultiDeal {
  const teams = dealTeams(deal)
  if (!teams.some(team => team.team_id === fromTeamId)) return deal
  const multi = teams.length >= 3
  const destinationOk = destinationTeamId != null
    && destinationTeamId !== fromTeamId
    && teams.some(team => team.team_id === destinationTeamId)
  if (multi && !destinationOk) return deal
  const next = writeSide(deal, fromTeamId, withPlayer(sidePlayers(deal, fromTeamId), player))
  if (!multi || destinationTeamId == null) return next
  return {
    ...next,
    destinations: { ...next.destinations, [playerMoveKey(fromTeamId, player)]: destinationTeamId },
  }
}

export function removeSelectedPlayer(deal: MultiDeal, fromTeamId: number, player: Player): MultiDeal {
  const next = writeSide(deal, fromTeamId, withoutPlayer(sidePlayers(deal, fromTeamId), player))
  const destinations = { ...next.destinations }
  delete destinations[playerMoveKey(fromTeamId, player)]
  return { ...next, destinations }
}

export function setPlayerDestination(deal: MultiDeal, fromTeamId: number, player: Player, toTeamId: number): MultiDeal {
  const teams = dealTeams(deal)
  if (teams.length < 3) return deal
  if (toTeamId === fromTeamId || !teams.some(team => team.team_id === toTeamId)) return deal
  if (!hasPlayer(sidePlayers(deal, fromTeamId), player)) return deal
  return {
    ...deal,
    destinations: { ...deal.destinations, [playerMoveKey(fromTeamId, player)]: toTeamId },
  }
}

/** Where each selected player goes. Two teams imply the other side. */
export function collectMoves(sides: DealSide[], destinations: Record<string, number>): TradeMove[] {
  const ids = new Set(sides.map(side => side.team.team_id))
  const moves: TradeMove[] = []
  for (const side of sides) {
    const others = otherDealTeams(sides.map(item => item.team), side.team.team_id)
    for (const player of side.players) {
      const explicit = destinations[playerMoveKey(side.team.team_id, player)]
      const toTeamId = explicit ?? (others.length === 1 ? others[0].team_id : undefined)
      if (toTeamId == null || toTeamId === side.team.team_id || !ids.has(toTeamId)) continue
      moves.push({ player, fromTeamId: side.team.team_id, toTeamId })
    }
  }
  return moves
}

export function destinationTeamId(sides: DealSide[], destinations: Record<string, number>, fromTeamId: number, player: Player): number | null {
  const move = collectMoves(sides, destinations).find(item =>
    item.fromTeamId === fromTeamId && item.player.player_name === player.player_name)
  return move?.toTeamId ?? null
}

export function packageZ(
  players: Player[],
  ranking: TradeRankingContext | undefined,
  viewMode: 'totals' | 'averages',
): Record<string, number> | null {
  if (!ranking || ranking.referencePool.length === 0 || players.length === 0) return null
  return tradeSideCategoryZs(players, ranking.referencePool, ranking.categories, ranking.reverseCategories, viewMode)
}

/** Per category what arrives minus what leaves, and their weighted average. */
export function netByCategory(
  categories: LedgerCategory['category'][],
  lossZ: Record<string, number> | null,
  gainZ: Record<string, number> | null,
  weighted: Partial<Record<string, number>>,
): { rows: LedgerCategory[]; netZ: number | null } {
  let netSum = 0
  let weightSum = 0
  const rows = categories.map(category => {
    const loss = lossZ?.[category] ?? null
    const gain = gainZ?.[category] ?? null
    const net = loss != null && gain != null ? gain - loss : null
    if (net != null) {
      const weight = weighted[category] ?? 1
      netSum += net * weight
      weightSum += weight
    }
    return { category, loss, gain, net }
  })
  return { rows, netZ: weightSum > 0 ? netSum / weightSum : null }
}

/** One ledger per team: who leaves, who arrives, and the package z of each. */
export function buildTeamLedgers(
  sides: DealSide[],
  destinations: Record<string, number>,
  ranking: TradeRankingContext | undefined,
  viewMode: 'totals' | 'averages',
  weights: Record<string, number> = {},
  myTeamId: number | null = null,
): TeamLedger[] {
  const moves = collectMoves(sides, destinations)
  const categories = orderCategories(ranking?.categories ?? [])
  const weighted = ranking
    ? effectiveRankingWeights(ranking.categories, weights as Record<RankingCategory, number>)
    : {}
  const ledgers = sides.map(side => {
    const leavingMoves = moves.filter(move => move.fromTeamId === side.team.team_id)
    const gettingMoves = moves.filter(move => move.toTeamId === side.team.team_id)
    const lossZ = packageZ(leavingMoves.map(move => move.player), ranking, viewMode)
    const gainZ = packageZ(gettingMoves.map(move => move.player), ranking, viewMode)
    const { rows, netZ } = netByCategory(categories, lossZ, gainZ, weighted)
    return {
      team: side.team,
      leaving: leavingMoves.map(move => ({ player: move.player, toTeamId: move.toTeamId })),
      getting: gettingMoves.map(move => ({ player: move.player, fromTeamId: move.fromTeamId })),
      categories: rows,
      netZ,
    }
  })
  if (myTeamId == null) return ledgers
  return [...ledgers].sort((a, b) => {
    if (a.team.team_id === myTeamId) return -1
    if (b.team.team_id === myTeamId) return 1
    return 0
  })
}

/**
 * Team cards across the page and the share image. At most three in a row.
 * Four cards are two rows of two, so a row is never a single leftover.
 */
export function packTeamRows<T>(items: T[]): T[][] {
  const rows: T[][] = []
  let index = 0
  while (index < items.length) {
    const left = items.length - index
    const size = left === 4 ? 2 : Math.min(3, left)
    rows.push(items.slice(index, index + size))
    index += size
  }
  return rows
}
