import type { RankingStats } from '../types/api'

/** Each team's place on the heatmap scale by column: every category, and `gp`. */
export type StandingsHeat = Map<number, Record<string, number>>

const NEUTRAL = 0.5
const isNumber = (v: number | undefined): v is number => typeof v === 'number' && !Number.isNaN(v)

/**
 * 0 is the lowest value, 0.5 the league average and 1 the highest, so the color says how
 * far a team is from the average, not its place. No value, or all the same: 0.5.
 */
function scale(values: (number | undefined)[]): number[] {
  const known = values.filter(isNumber)
  const low = Math.min(...known), high = Math.max(...known)
  const average = known.reduce((sum, v) => sum + v, 0) / known.length
  return values.map(v => {
    if (!isNumber(v) || high === low) return NEUTRAL
    return v < average ? (0.5 * (v - low)) / (average - low) : 0.5 + (0.5 * (v - average)) / (high - average)
  })
}

/** Fewer is better (turnovers): the teams with more of it hold fewer roto points. */
function lowerIsBetter(values: (number | undefined)[], points: (number | undefined)[]): boolean {
  const pairs = values.flatMap((v, i) => (isNumber(v) && isNumber(points[i]) ? [[v, points[i]]] : []))
  const mean = (k: 0 | 1) => pairs.reduce((sum, p) => sum + p[k], 0) / pairs.length
  const v0 = mean(0), p0 = mean(1)
  return pairs.reduce((sum, [v, p]) => sum + (v - v0) * (p - p0), 0) < 0
}

/** The standings heatmap: how each team compares with the league average, green end best. */
export function standingsHeat(rows: RankingStats[], categoryKeys: string[]): StandingsHeat {
  const heat: StandingsHeat = new Map(rows.map(r => [r.team.team_id, {}]))
  const put = (key: string, scaled: number[]) => rows.forEach((r, i) => { heat.get(r.team.team_id)![key] = scaled[i] })
  for (const key of categoryKeys) {
    const values = rows.map(r => r.stats?.[key])
    const scaled = scale(values)
    put(key, lowerIsBetter(values, rows.map(r => r.category_ranks?.[key])) ? scaled.map(n => 1 - n) : scaled)
  }
  put('gp', scale(rows.map(r => r.gp)))
  return heat
}
