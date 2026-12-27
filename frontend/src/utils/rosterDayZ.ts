import type { CSSProperties } from 'react'
import type { Player, RosterDayPlayer, RosterDayStats } from '../types/api'
import type { StarterTotals } from './rosterDay'
import type { ZScoreSource } from '../components/boxScores/ZScoreBreakdown'
import { explainGameLine, gameAsPlayer, gameZ } from '../components/boxScores/slateValues'
import { categoryZAgainstPool, type ScoreExplanation } from './playerRankings'
import { rosterStatHeatStyle } from './teamRosterStatMeta'

/** Daily stat columns, in table order. MIN stays plain when heatmap is on. */
export const DAILY_HEAT_CATEGORY: (string | null)[] = [
  null, 'FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS',
]

export const rosterDayHasLine = (player: RosterDayPlayer) =>
  (player.status === 'played' || player.status === 'live') && !!player.stats

/** One day's box line keyed the way the box score and game log score a game. */
export function rosterDayLineStats(s: RosterDayStats): Record<string, number> {
  return {
    MIN: s.minutes, PTS: s.pts, REB: s.reb, AST: s.ast, STL: s.stl, BLK: s.blk, TO: s.to,
    '3PM': s.three_pm, FGM: s.fgm, FGA: s.fga, FTM: s.ftm, FTA: s.fta,
    'FG%': s.fga > 0 ? s.fgm / s.fga : 0,
    'FT%': s.fta > 0 ? s.ftm / s.fta : 0,
  }
}

/** Combined starter counting stats and attempts, split across the starters who played. Percentages stay rates. */
export function rosterDayTotalsAverageStats(totals: StarterTotals): Record<string, number> {
  const line = rosterDayLineStats(totals)
  const n = totals.games
  if (n <= 1) return line
  return {
    MIN: line.MIN / n, PTS: line.PTS / n, REB: line.REB / n, AST: line.AST / n, STL: line.STL / n, BLK: line.BLK / n, TO: line.TO / n,
    '3PM': line['3PM'] / n, FGM: line.FGM / n, FGA: line.FGA / n, FTM: line.FTM / n, FTA: line.FTA / n,
    'FG%': line['FG%'], 'FT%': line['FT%'],
  }
}

/**
 * Starters' Z: the average starter line against the league, so each counting
 * stat is compared with the league average times the starters who played.
 * Null with no games or no pool.
 */
export function rosterDayTotalsZ(
  totals: StarterTotals,
  seasonPlayers: Player[] | undefined,
  source: ZScoreSource | undefined,
): number | null {
  if (!source || !seasonPlayers?.length || totals.games <= 0) return null
  return gameZ(rosterDayTotalsAverageStats(totals), seasonPlayers, source.categories, source.reverseCategories, source.weights)
}

/** Breakdown of the starters' Z: counting totals vs league average × starters who played. */
export function explainRosterDayTotals(
  totals: StarterTotals,
  source: ZScoreSource,
): ScoreExplanation | null {
  if (totals.games <= 0) return null
  const scored = explainGameLine(rosterDayTotalsAverageStats(totals), source.pool, source.categories, source.reverseCategories)
  if (!scored) return null
  const n = totals.games
  return {
    totalZ: scored.totalZ,
    categories: scored.categories.map(line => {
      if (line.kind === 'percentage') {
        const made = line.category === 'FT%' ? totals.ftm : totals.fgm
        const attempts = line.category === 'FT%' ? totals.fta : totals.fga
        return { ...line, made, attempts }
      }
      return { ...line, playerValue: line.playerValue * n, poolMean: line.poolMean * n }
    }),
  }
}

/** This game's Z against the season pool, or null when the line or pool is missing. */
export function rosterDayPlayerZ(
  player: RosterDayPlayer,
  seasonPlayers: Player[] | undefined,
  source: ZScoreSource | undefined,
): number | null {
  if (!source || !seasonPlayers?.length || !rosterDayHasLine(player) || !player.stats) return null
  return gameZ(rosterDayLineStats(player.stats), seasonPlayers, source.categories, source.reverseCategories, source.weights)
}

/** Category z of one Daily stat column for this game, for heatmap colour. */
export function rosterDayColumnZ(
  player: RosterDayPlayer,
  columnIndex: number,
  source: ZScoreSource | undefined,
): number | undefined {
  const category = DAILY_HEAT_CATEGORY[columnIndex]
  if (!category || !source || !rosterDayHasLine(player) || !player.stats) return undefined
  if (!source.categories.includes(category)) return undefined
  const catZ = categoryZAgainstPool(
    gameAsPlayer(rosterDayLineStats(player.stats)),
    source.pool,
    'per_game',
    source.categories,
    new Set(source.reverseCategories),
  )
  return catZ[category]
}

export function rosterDayHeatStyle(
  player: RosterDayPlayer,
  columnIndex: number,
  heatmap: boolean,
  source: ZScoreSource | undefined,
  isDark: boolean,
): CSSProperties | undefined {
  if (!heatmap) return undefined
  return rosterStatHeatStyle(rosterDayColumnZ(player, columnIndex, source), isDark)
}
