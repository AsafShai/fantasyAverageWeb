import type { PendingTrade, Trade } from '../../types/activity'

export interface TradePlayerRef {
  player_id: number
  name: string
}

export interface TeamTradeView {
  got: TradePlayerRef[]
  sent: TradePlayerRef[]
  partnerIds: number[]
}

interface SideLike {
  team_id: number
  received: { player_id: number; name: string }[]
}

/** What this team received and sent. Null when the team is not in the trade. */
export function tradeForTeam(sides: SideLike[], teamId: number): TeamTradeView | null {
  if (!sides.some(side => side.team_id === teamId)) return null
  const mine = sides.find(side => side.team_id === teamId)
  const others = sides.filter(side => side.team_id !== teamId)
  const names = (players: { player_id: number; name: string }[]): TradePlayerRef[] =>
    players.map(player => ({ player_id: player.player_id, name: player.name }))
  return {
    got: names(mine?.received ?? []),
    sent: others.flatMap(side => names(side.received)),
    partnerIds: others.map(side => side.team_id),
  }
}

export function teamCompletedTrades(trades: Trade[] | undefined, teamId: number): Trade[] {
  return [...(trades ?? [])]
    .filter(trade => trade.sides.some(side => side.team_id === teamId))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.accepted_at ?? '').localeCompare(a.accepted_at ?? ''))
}

export function teamPendingTrades(trades: PendingTrade[] | undefined, teamId: number): PendingTrade[] {
  return (trades ?? []).filter(trade => trade.sides.some(side => side.team_id === teamId))
}

export function teamHasTrades(
  trades: Trade[] | undefined,
  pending: PendingTrade[] | undefined,
  teamId: number,
): boolean {
  return teamCompletedTrades(trades, teamId).length > 0 || teamPendingTrades(pending, teamId).length > 0
}
