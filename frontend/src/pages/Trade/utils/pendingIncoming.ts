import type { PendingTrade } from '../../../types/activity'
import type { Player } from '../../../types/api'
import { samePlayer } from './tradeShare'

/** Stable key for a roster row, so a pending arrival can be labeled without renaming him. */
export function playerPendingKey(player: { player_id?: number | null; player_name: string }): string {
  return player.player_id != null ? `id:${player.player_id}` : `name:${player.player_name}`
}

export function isTradePending(
  player: { player_id?: number | null; player_name: string },
  pendingKeys: ReadonlySet<string> | undefined,
): boolean {
  return pendingKeys?.has(playerPendingKey(player)) ?? false
}

/** Players each team is about to receive, resolved to full stat rows for the analyzer. */
export function pendingIncomingByTeam(
  trades: PendingTrade[] | undefined,
  players: Player[],
): Map<number, Player[]> {
  const byId = new Map<number, Player>()
  const byName = new Map<string, Player>()
  for (const player of players) {
    if (player.has_data === false) continue
    if (player.player_id != null) byId.set(player.player_id, player)
    byName.set(player.player_name, player)
  }

  const out = new Map<number, Player[]>()
  for (const trade of trades ?? []) {
    for (const side of trade.sides) {
      const list = out.get(side.team_id) ?? []
      for (const received of side.received) {
        const player = byId.get(received.player_id) ?? byName.get(received.name)
        if (!player || list.some(existing => samePlayer(existing, player))) continue
        list.push(player)
      }
      if (list.length > 0) out.set(side.team_id, list)
    }
  }
  return out
}

export interface RosterWithPending {
  players: Player[]
  pendingKeys: Set<string>
}

/** Roster plus players this team is about to receive. Arrivals already on the roster stay unlabeled. */
export function rosterWithPending(roster: Player[] | undefined, incoming: Player[]): RosterWithPending {
  const base = roster ?? []
  const extra: Player[] = []
  const pendingKeys = new Set<string>()
  for (const player of incoming) {
    if (player.has_data === false) continue
    if (base.some(existing => samePlayer(existing, player)) || extra.some(existing => samePlayer(existing, player))) continue
    extra.push(player)
    pendingKeys.add(playerPendingKey(player))
  }
  return { players: extra.length > 0 ? [...base, ...extra] : base, pendingKeys }
}
