import type { LeagueRankings, RankingStats } from '../../types/api'
import { DEFAULT_CATEGORIES } from '../../utils/playerRankings'
import { formatSlateCategoryValue } from './slateCategoryTotals'

export type SlateComparison = 'league' | 'team'
export type SlateSeasonAverages = Record<SlateComparison, Record<string, number | undefined>>

/** Values are rounded as displayed, with shooting percentages in percentage points. */
export function slateComparisonHeat(category: string, value: number, baseline: number) {
  const diff = value - baseline
  if (!Number.isFinite(diff) || diff === 0) return undefined

  // Use percentage points for shooting, relative gaps for counting stats.
  // A floor of one per game keeps small or zero baselines from exaggerating the color.
  const fullShade = category.endsWith('%') ? 8 : Math.max(1, Math.abs(baseline)) * .3
  return {
    direction: diff > 0 ? 'above' as const : 'below' as const,
    strength: Math.min(Math.abs(diff) / fullShade, 1),
  }
}

export function slateCategoryComparison(
  category: string,
  displayedAverage: string,
  averages: SlateSeasonAverages,
  target: SlateComparison,
) {
  const benchmarks = {
    league: formatSlateCategoryValue(category, averages.league[category]),
    team: formatSlateCategoryValue(category, averages.team[category]),
  }
  // Compare at the displayed precision so visually equal values stay neutral.
  const heat = slateComparisonHeat(category, Number.parseFloat(displayedAverage), Number.parseFloat(benchmarks[target]))
  return { benchmarks, comparison: heat ? { ...heat, target } : undefined }
}

const FIELD: Record<string, keyof Pick<RankingStats, 'fg_percentage' | 'ft_percentage' | 'three_pm' | 'reb' | 'ast' | 'stl' | 'blk' | 'pts'>> = {
  'FG%': 'fg_percentage', 'FT%': 'ft_percentage', '3PM': 'three_pm',
  REB: 'reb', AST: 'ast', STL: 'stl', BLK: 'blk', PTS: 'pts',
}

function categoryValue(row: RankingStats | undefined, category: string) {
  const value = row?.stats?.[category] ?? row?.[FIELD[category]]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/** Match the standings' season baseline: the mean of fantasy teams' per-game averages. */
export function slateSeasonAverages(
  rankings: LeagueRankings | undefined,
  teamId: number | null,
  categories: readonly string[] = DEFAULT_CATEGORIES,
): SlateSeasonAverages {
  const averages: SlateSeasonAverages = { league: {}, team: {} }
  if (!rankings) return averages

  const totalsByTeam = new Map(rankings.totals_rankings.map(row => [row.team.team_id, row]))
  for (const category of categories) {
    let sum = 0
    let count = 0
    for (const row of rankings.averages_rankings) {
      if (row.gp <= 0) continue
      let value = categoryValue(row, category)
      // The API only normalizes counting stats used in league scoring.
      if (!category.endsWith('%') && !rankings.categories.includes(category)) {
        const total = categoryValue(totalsByTeam.get(row.team.team_id), category)
        value = total != null && row.gp > 0 ? total / row.gp : undefined
      }
      if (value == null) continue
      if (row.team.team_id === teamId) averages.team[category] = value
      sum += value
      count++
    }
    if (count > 0) averages.league[category] = sum / count
  }
  return averages
}
