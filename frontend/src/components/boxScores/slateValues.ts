import type { Player } from '../../types/api'
import type { SlateLine, SlatePlayerValue, SlateValues } from '../../types/boxScore'
import { categoryZAgainstPool, computePlayerRankings, effectiveRankingWeights, explainScoreAgainstPool, scoreAgainstPool, seasonReferencePool, type RankingsConfig, type ScoreExplanation } from '../../utils/playerRankings'
import type { CategoryWeights } from '../../utils/categoryWeights'

/** Use confirmed seconds when a final box rounds minutes down to zero. */
export function slatePlayedSeconds(line: SlateLine): number {
  if (line.played_seconds != null) return line.played_seconds
  const [minutes, seconds = '0'] = (line.min ?? '').split(':')
  const displayed = Number(minutes) * 60 + Number(seconds)
  return Math.max(Number.isFinite(displayed) ? displayed : 0, (line.stats?.MIN ?? 0) * 60)
}

/** One game's numbers as a player line: one game played (none without minutes),
 * the numbers in the generic stats dict the rankings read. */
export function gameAsPlayer(stats: Record<string, number>, who: { name?: string; team?: string; position?: string; id?: string | number } = {}): Player {
  const s = stats
  const minutes = s.MIN ?? 0
  return {
    player_name: who.name ?? '',
    pro_team: who.team ?? '',
    positions: who.position ? [who.position] : [],
    team_id: 0,
    status: 'FREEAGENT',
    player_id: Number(who.id) || null,
    stats: {
      pts: s.PTS ?? 0, reb: s.REB ?? 0, ast: s.AST ?? 0, stl: s.STL ?? 0, blk: s.BLK ?? 0,
      fgm: s.FGM ?? 0, fga: s.FGA ?? 0, ftm: s.FTM ?? 0, fta: s.FTA ?? 0,
      fg_percentage: s['FG%'] ?? 0, ft_percentage: s['FT%'] ?? 0, three_pm: s['3PM'] ?? 0,
      minutes, gp: minutes > 0 ? 1 : 0,
      stats: s,
    },
  }
}

function asPlayer(line: SlateLine): Player {
  return gameAsPlayer(line.stats, { name: line.name, team: line.team_abbr, position: line.position, id: line.player_id })
}

/** The pool a night's z-scores are measured against: the season, or the night itself before two players have played. */
export function slateReferencePool(values: Pick<SlateValues, 'categories' | 'reverse_categories' | 'players'>, seasonPlayers: Player[]): Player[] {
  const { categories } = values
  if (categories.length === 0) return []
  const reverse = new Set(values.reverse_categories)
  const weights = Object.fromEntries(categories.map(c => [c, 1]))
  const season = seasonReferencePool(seasonPlayers, categories, reverse)
  if (season.length > 0) return season
  const config: RankingsConfig = { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights }
  return computePlayerRankings(values.players.map(asPlayer).filter(p => p.stats.minutes > 0), config, categories, reverse).map(r => r.player)
}

/** Category lines for one box-score z, each before its weight. Null before there is a pool to measure against. */
export function explainGameLine(stats: Record<string, number>, pool: Player[], categories: string[], reverseCategories: string[]): ScoreExplanation | null {
  if (pool.length === 0 || categories.length === 0) return null
  const weights = Object.fromEntries(categories.map(c => [c, 1]))
  return explainScoreAgainstPool(gameAsPlayer(stats), pool, 'per_game', weights, categories, new Set(reverseCategories))
}

/**
 * Every line's Z, by the Player Rankings page's own code and default settings
 * (per game, no minimums), under the site's category `weights`: left out, every
 * category counts at 1. Highest Z first.
 *
 * A line is measured against the season's pool, the way a season line is: the
 * number then means the same on a three-game night and a full one, and is the
 * one the game log and the player report give that game. Before two
 * players have played this season the pool is the players who logged minutes
 * that night.
 */
export function slatePlayerValues(values: SlateValues, seasonPlayers: Player[], weights: CategoryWeights = {}): SlatePlayerValue[] {
  const { categories } = values
  if (categories.length === 0) return values.players.map(line => ({ ...line, z: 0 }))
  const reverse = new Set(values.reverse_categories)
  const pool = slateReferencePool(values, seasonPlayers)
  if (pool.length === 0) return values.players.map(line => ({ ...line, z: 0 }))

  return values.players
    .map((line): SlatePlayerValue => {
      const categoryZ = categoryZAgainstPool(asPlayer(line), pool, 'per_game', categories, reverse)
      const z = categories.reduce((sum, cat) => sum + categoryZ[cat] * (weights[cat] ?? 1), 0) / categories.length
      return { ...line, z, categoryZ }
    })
    .sort((a, b) => b.z - a.z)
}

/** The same lines under other weights, highest Z first. A category's own Z stays as it was. */
export function reweighLines(players: SlatePlayerValue[], weights: CategoryWeights = {}): SlatePlayerValue[] {
  return players
    .map(player => {
      const scores = Object.entries(player.categoryZ ?? {})
      if (scores.length === 0) return player
      return { ...player, z: scores.reduce((sum, [cat, z]) => sum + z * (weights[cat] ?? 1), 0) / scores.length }
    })
    .sort((a, b) => b.z - a.z)
}

/**
 * One game's Z against the season's pool: the number slatePlayerValues gives
 * that line. Null before two players have played this season.
 */
export function gameZ(stats: Record<string, number>, seasonPlayers: Player[], categories: string[], reverseCategories: string[], weights: CategoryWeights = {}): number | null {
  if (categories.length === 0) return null
  const reverse = new Set(reverseCategories)
  const pool = seasonReferencePool(seasonPlayers, categories, reverse)
  if (pool.length === 0) return null
  return scoreAgainstPool(gameAsPlayer(stats), pool, 'per_game', effectiveRankingWeights(categories, weights), categories, reverse)
}
