import type { DepthChartPosition } from '../types/api'

/** Players removed from the chart because their injury status is toggled off. */
export function countInjuryHiddenPlayers(
  positions: DepthChartPosition[],
  excludedStatuses: Set<string>,
): number {
  if (excludedStatuses.size === 0) return 0
  let hidden = 0
  for (const pos of positions) {
    for (const player of pos.players) {
      if (player.injury && excludedStatuses.has(player.injury.status)) hidden += 1
    }
  }
  return hidden
}