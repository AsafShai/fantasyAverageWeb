import type { Player } from '../../types/api'
import type { SlateLine, SlatePlayerValue, SlateValues } from '../../types/boxScore'
import { computePlayerRankings, scoreAgainstPool, seasonReferencePool, type RankingsConfig } from '../../utils/playerRankings'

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

/**
 * Every line's Z, by the Player Rankings page's own code and default settings
 * (per game, no minimums, equal weights). Highest Z first.
 *
 * A line is measured against the season's pool, the way a season line is: the
 * number then means the same on a three-game night and a full one, and is the
 * one the game log and the player report give that game. In the first nights
 * of a season, before that pool exists, the pool is the players who logged
 * minutes that night.
 */
export function slatePlayerValues(values: SlateValues, seasonPlayers: Player[]): SlatePlayerValue[] {
  const { categories } = values
  if (categories.length === 0) return values.players.map(line => ({ ...line, z: 0 }))
  const reverse = new Set(values.reverse_categories)
  const weights = Object.fromEntries(categories.map(c => [c, 1]))

  const players = values.players.map(asPlayer)
  let pool = seasonReferencePool(seasonPlayers, categories, reverse)
  if (pool.length === 0) {
    const config: RankingsConfig = { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights }
    pool = computePlayerRankings(players.filter(p => p.stats.minutes > 0), config, categories, reverse).map(r => r.player)
  }

  return values.players
    .map((line, i) => ({ ...line, z: pool.length > 0 ? scoreAgainstPool(players[i], pool, 'per_game', weights, categories, reverse) : 0 }))
    .sort((a, b) => b.z - a.z)
}

/**
 * One game's Z against the season's pool: the number slatePlayerValues gives
 * that line. Null in the first nights of a season, before that pool exists.
 */
export function gameZ(stats: Record<string, number>, seasonPlayers: Player[], categories: string[], reverseCategories: string[]): number | null {
  if (categories.length === 0) return null
  const reverse = new Set(reverseCategories)
  const pool = seasonReferencePool(seasonPlayers, categories, reverse)
  if (pool.length === 0) return null
  const weights = Object.fromEntries(categories.map(c => [c, 1]))
  return scoreAgainstPool(gameAsPlayer(stats), pool, 'per_game', weights, categories, reverse)
}
