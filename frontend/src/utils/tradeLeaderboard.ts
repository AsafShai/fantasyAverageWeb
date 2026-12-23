import type { ActivityPlayer, Trade } from '../types/activity'

export const TRADE_DETAIL_ID = 'trade-detail'

export interface PlayerTrade {
  id: string
  date: string
  receivedBy: number
  sentBy: number | null
}

export interface TradedPlayer {
  player: ActivityPlayer
  trades: PlayerTrade[]
}

/** Rank distinct player/deal pairs from completed trades, newest deal first for each player. */
export function rankTradedPlayers(trades: readonly Trade[]): TradedPlayer[] {
  const time = (trade: Trade) => Date.parse(trade.accepted_at ?? trade.date)
  const newestFirst = [...trades].sort((a, b) => b.date.localeCompare(a.date) || time(b) - time(a) || a.id.localeCompare(b.id))
  const players = new Map<number, { entry: TradedPlayer; latest: Trade }>()
  const seenTrades = new Set<string>()

  for (const trade of newestFirst) {
    if (seenTrades.has(trade.id)) continue
    seenTrades.add(trade.id)
    const participants = [...new Set(trade.sides.map((side) => side.team_id))]
    const seenPlayers = new Set<number>()

    for (const side of trade.sides) {
      for (const { player_id, name } of side.received) {
        if (seenPlayers.has(player_id)) continue
        seenPlayers.add(player_id)
        let player = players.get(player_id)
        if (!player) {
          player = { entry: { player: { player_id, name }, trades: [] }, latest: trade }
          players.set(player_id, player)
        }
        player.entry.trades.push({
          id: trade.id,
          date: trade.date,
          receivedBy: side.team_id,
          // A multi-team deal tells us who received a player, not which team sent him.
          sentBy: participants.length === 2 ? participants.find((id) => id !== side.team_id) ?? null : null,
        })
      }
    }
  }

  return [...players.values()].sort((a, b) =>
    b.entry.trades.length - a.entry.trades.length
    || b.latest.date.localeCompare(a.latest.date)
    || time(b.latest) - time(a.latest)
    || a.entry.player.name.localeCompare(b.entry.player.name)
    || a.entry.player.player_id - b.entry.player.player_id,
  ).map(({ entry }) => entry)
}
