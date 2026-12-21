import type { Player, Team } from '../../types/api'
import { FA, activeMoves, type Deal, type LaneId } from './dealModel'
import type { DealSide } from '../Trade/utils/multiTeam'
import { playerMoveKey, type TeamLedger } from '../Trade/utils/multiTeam'
import { tradeSideCategoryZs } from '../Trade/utils/tradeCategoryZ'
import { effectiveRankingWeights, type RankingCategory } from '../../utils/playerRankings'
import { orderCategories } from '../../utils/statOrder'
import type { TradeRankingContext } from '../Trade/utils/playerValues'

/** Title counts only fantasy teams. Free-agent pick-ups and waiver drops are not a third team. */
export function shareDealTitle(deal: Deal, laneName: (id: LaneId) => string): string {
  if (deal.teams.length === 2 && !deal.moves.some(m => m.from === FA || m.to === FA)) {
    return `${laneName(deal.teams[0])} ⇄ ${laneName(deal.teams[1])}`
  }
  const n = deal.teams.length
  return `${n}-team trade`
}

export function shareLaneName(id: number, teamName: (id: number) => string, asDestination = false): string {
  if (id === FA) return asDestination ? 'Waivers' : 'Free agents'
  return teamName(id)
}

/** Fantasy-team ledgers only. Drops go to Waivers; pick-ups come from Free agents. */
export function buildMergeLedgers(
  deal: Deal,
  playerOf: (key: string) => Player | undefined,
  teamName: (id: number) => string,
  ranking: TradeRankingContext | undefined,
  viewMode: 'totals' | 'averages',
  weights: Record<string, number>,
): { sides: DealSide[]; ledgers: TeamLedger[]; destinations: Record<string, number> } {
  const moves = activeMoves(deal)
  const toPlayers = (keys: string[]) => keys.flatMap(k => { const p = playerOf(k); return p ? [p] : [] })
  const sides: DealSide[] = deal.teams.map(id => ({
    team: { team_id: id, team_name: teamName(id) },
    players: toPlayers(moves.filter(m => m.from === id).map(m => m.key)),
  }))
  const destinations: Record<string, number> = {}
  for (const m of moves) {
    const p = playerOf(m.key)
    if (p) destinations[playerMoveKey(m.from, p)] = m.to
  }
  const categories = orderCategories(ranking?.categories ?? [])
  const weighted = ranking ? effectiveRankingWeights(ranking.categories, weights as Record<RankingCategory, number>) : {}
  const ledgers: TeamLedger[] = deal.teams.map(id => {
    const leaving = moves.filter(m => m.from === id).flatMap(m => {
      const player = playerOf(m.key)
      return player ? [{ player, toTeamId: m.to }] : []
    })
    const getting = moves.filter(m => m.to === id).flatMap(m => {
      const player = playerOf(m.key)
      return player ? [{ player, fromTeamId: m.from }] : []
    })
    const lossZ = ranking && leaving.length
      ? tradeSideCategoryZs(leaving.map(i => i.player), ranking.referencePool, ranking.categories, ranking.reverseCategories, viewMode)
      : null
    const gainZ = ranking && getting.length
      ? tradeSideCategoryZs(getting.map(i => i.player), ranking.referencePool, ranking.categories, ranking.reverseCategories, viewMode)
      : null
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
    return {
      team: { team_id: id, team_name: teamName(id) } as Team,
      leaving,
      getting,
      categories: rows,
      netZ: weightSum > 0 ? netSum / weightSum : null,
    }
  })
  return { sides, ledgers, destinations }
}

export function pickupDropSummary(deal: Deal, playerOf: (key: string) => Player | undefined, teamName: (id: number) => string): string {
  const moves = activeMoves(deal)
  const pickups = moves.filter(m => m.from === FA).flatMap(m => {
    const p = playerOf(m.key)
    return p ? [`${p.player_name} → ${teamName(m.to)}`] : []
  })
  const drops = moves.filter(m => m.to === FA).flatMap(m => {
    const p = playerOf(m.key)
    return p ? [`${p.player_name} → Waivers`] : []
  })
  return [...pickups, ...drops].join(' · ')
}
