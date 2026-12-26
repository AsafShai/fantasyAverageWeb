import type { CategoryWeights } from './categoryWeights'
import type { Player, PlayerMatchup, ProjectionStats } from '../types/api'
import { coherentInts } from './coherentRound'
import { categoryZAgainstPool, DEFAULT_CATEGORIES, explainScoreAgainstPool, seasonReferencePool, type RankingCategory, type ScoreExplanation } from './playerRankings'

export type ProjectionSortKey = 'z' | 'pts' | 'min' | 'reb' | 'ast' | 'three_pm' | 'stl' | 'blk' | 'fg_pct' | 'ft_pct'
export type ProjectionSortDir = 'asc' | 'desc'

export const PROJECTION_SORTS: { key: ProjectionSortKey; label: string }[] = [
  { key: 'z', label: 'Z' },
  { key: 'pts', label: 'PTS' },
  { key: 'min', label: 'MIN' },
  { key: 'reb', label: 'REB' },
  { key: 'ast', label: 'AST' },
  { key: 'three_pm', label: '3PM' },
  { key: 'stl', label: 'STL' },
  { key: 'blk', label: 'BLK' },
  { key: 'fg_pct', label: 'FG%' },
  { key: 'ft_pct', label: 'FT%' },
]

export const PROJECTION_STAT_COLS: [Exclude<ProjectionSortKey, 'z' | 'min' | 'fg_pct' | 'ft_pct'>, string][] = [
  ['three_pm', '3PM'], ['reb', 'REB'], ['ast', 'AST'], ['stl', 'STL'], ['blk', 'BLK'], ['pts', 'PTS'],
]

export const PROJECTION_Z_TITLE =
  'This projected line versus the season pool. The average of each category\'s z-score, times its weight in Settings. 0 matches the average.'

export const PROJECTION_STATUS = {
  green: { label: 'Ready', hint: 'Minutes look stable' },
  amber: { label: 'Uncertain', hint: 'Minutes or role are less sure' },
  red: { label: 'No data', hint: 'Not enough history to project' },
} as const

/** Adds a team to a filter's picks, or takes it out. */
export function toggleTeam(picked: readonly string[], team: string): string[] {
  return picked.includes(team) ? picked.filter((t) => t !== team) : [...picked, team]
}

/** Sort value from the model's line, so a minutes edit does not jump the row. */
export function projectionSortValue(
  matchup: PlayerMatchup,
  key: ProjectionSortKey,
  zPool: Player[] = [],
  integerMode = false,
  weights?: CategoryWeights,
): number {
  const projection = matchup.projection
  if (!projection || projection.status === 'red' || !projection.stats) return Number.NEGATIVE_INFINITY
  if (key === 'min') return projection.default_minutes
  if (key === 'z') {
    return projectionLineZ(matchup, displayedProjectionStats(projection.stats, integerMode), zPool, weights) ?? Number.NEGATIVE_INFINITY
  }
  return projection.stats[key]
}

export function sortProjectionRows(
  rows: PlayerMatchup[],
  key: ProjectionSortKey,
  dir: ProjectionSortDir,
  zPool: Player[] = [],
  integerMode = false,
  weights?: CategoryWeights,
): PlayerMatchup[] {
  const sign = dir === 'desc' ? -1 : 1
  return [...rows].sort((a, b) => {
    const left = projectionSortValue(a, key, zPool, integerMode, weights)
    const right = projectionSortValue(b, key, zPool, integerMode, weights)
    const leftMissing = !Number.isFinite(left)
    const rightMissing = !Number.isFinite(right)
    if (leftMissing || rightMissing) {
      if (leftMissing !== rightMissing) return leftMissing ? 1 : -1
      return a.player_name.localeCompare(b.player_name)
    }
    const delta = left - right
    if (delta !== 0) return sign * delta
    return a.player_name.localeCompare(b.player_name)
  })
}

export function matchupLabel(matchup: Pick<PlayerMatchup, 'pro_team' | 'is_home' | 'opponent'>): string {
  return `${matchup.pro_team} ${matchup.is_home ? 'vs' : '@'} ${matchup.opponent}`
}

export const PROJECTION_Z_CATEGORIES: Record<string, RankingCategory> = {
  fg_pct: 'FG%',
  ft_pct: 'FT%',
  three_pm: '3PM',
  reb: 'REB',
  ast: 'AST',
  stl: 'STL',
  blk: 'BLK',
  pts: 'PTS',
}

/** The line on screen: integer mode uses the same coherent rounding as the cells. */
export function displayedProjectionStats(stats: ProjectionStats, integerMode: boolean): ProjectionStats {
  if (!integerMode) return stats
  const whole = coherentInts(stats)
  return {
    pts: whole.pts,
    reb: Math.round(stats.reb),
    ast: Math.round(stats.ast),
    three_pm: whole.three_pm,
    stl: Math.round(stats.stl),
    blk: Math.round(stats.blk),
    fgm: whole.fgm,
    fga: whole.fga,
    ftm: whole.ftm,
    fta: whole.fta,
    fg_pct: whole.fga > 0 ? whole.fgm / whole.fga : stats.fg_pct,
    ft_pct: whole.fta > 0 ? whole.ftm / whole.fta : stats.ft_pct,
  }
}

/** One projected line as a one-game player, so rankings can score it. */
export function projectionAsPlayer(matchup: PlayerMatchup, stats: ProjectionStats): Player {
  return {
    player_name: matchup.player_name,
    player_id: null,
    pro_team: matchup.pro_team,
    positions: matchup.positions,
    team_id: 0,
    status: 'FREEAGENT',
    stats: {
      pts: stats.pts, reb: stats.reb, ast: stats.ast, stl: stats.stl, blk: stats.blk,
      three_pm: stats.three_pm, fgm: stats.fgm, fga: stats.fga, ftm: stats.ftm, fta: stats.fta,
      fg_percentage: stats.fg_pct, ft_percentage: stats.ft_pct,
      minutes: matchup.projection?.default_minutes ?? 0,
      gp: 1,
      stats: {
        PTS: stats.pts, REB: stats.reb, AST: stats.ast, STL: stats.stl, BLK: stats.blk,
        '3PM': stats.three_pm, FGM: stats.fgm, FGA: stats.fga, FTM: stats.ftm, FTA: stats.fta,
        'FG%': stats.fg_pct, 'FT%': stats.ft_pct,
      },
    },
  }
}

/** Season players when the list is loaded; otherwise tonight's projected lines. */
export function projectionZPool(seasonPlayers: Player[] | undefined, slate: PlayerMatchup[], integerMode = false): Player[] {
  const season = seasonReferencePool(seasonPlayers ?? [])
  if (season.length > 0) return season
  return slate.flatMap(matchup => {
    const stats = matchup.projection?.stats
    return stats && matchup.projection?.status !== 'red'
      ? [projectionAsPlayer(matchup, displayedProjectionStats(stats, integerMode))]
      : []
  })
}

export function projectionCategoryZ(
  matchup: PlayerMatchup,
  stats: ProjectionStats,
  pool: Player[],
): Partial<Record<RankingCategory, number>> {
  if (pool.length < 2) return {}
  return categoryZAgainstPool(projectionAsPlayer(matchup, stats), pool, 'per_game', DEFAULT_CATEGORIES)
}

/** Average of the category z-scores times their weights, the same total Z as Box Scores. */
export function projectionLineZ(
  matchup: PlayerMatchup,
  stats: ProjectionStats,
  pool: Player[],
  weights: CategoryWeights = {},
): number | undefined {
  const z = projectionCategoryZ(matchup, stats, pool)
  if (DEFAULT_CATEGORIES.some(cat => z[cat] == null || !Number.isFinite(z[cat]))) return undefined
  return DEFAULT_CATEGORIES.reduce((sum, cat) => sum + (z[cat] ?? 0) * (weights[cat] ?? 1), 0) / DEFAULT_CATEGORIES.length
}

/** Category lines behind a projected line's Z, each before its weight, for the same breakdown Box Scores opens. */
export function projectionScoreExplanation(
  matchup: PlayerMatchup,
  stats: ProjectionStats,
  pool: Player[],
): ScoreExplanation | null {
  if (pool.length < 2) return null
  return explainScoreAgainstPool(projectionAsPlayer(matchup, stats), pool, 'per_game', {}, DEFAULT_CATEGORIES)
}

export function projectionZHeat(z: number | undefined) {
  if (z == null || !Number.isFinite(z) || Math.abs(z) < 0.5) return undefined
  return {
    direction: z > 0 ? 'above' as const : 'below' as const,
    strength: Math.min(1, (Math.abs(z) - 0.5) / 2.5),
  }
}

export function signedProjectionZ(z: number) {
  const text = Math.abs(z).toFixed(2)
  return z > 0 ? `+${text}` : z < 0 ? `−${text}` : '0.00'
}
