import type { Player } from '../../types/api'
import type { SlateLine, SlatePlayerValue, SlateValues } from '../../types/boxScore'
import { rankingReferencePool, scoreAgainstPool, type RankingsConfig } from '../../utils/playerRankings'

/** A box-score line in the shape the Player Rankings page ranks: one game
 * played (none for a 0-minute line), its numbers in the generic stats dict. */
function asPlayer(line: SlateLine): Player {
  const s = line.stats
  const minutes = s.MIN ?? 0
  return {
    player_name: line.name,
    pro_team: line.team_abbr,
    positions: line.position ? [line.position] : [],
    team_id: 0,
    status: 'FREEAGENT',
    player_id: Number(line.player_id) || null,
    stats: {
      pts: s.PTS ?? 0, reb: s.REB ?? 0, ast: s.AST ?? 0, stl: s.STL ?? 0, blk: s.BLK ?? 0,
      fgm: s.FGM ?? 0, fga: s.FGA ?? 0, ftm: s.FTM ?? 0, fta: s.FTA ?? 0,
      fg_percentage: s['FG%'] ?? 0, ft_percentage: s['FT%'] ?? 0, three_pm: s['3PM'] ?? 0,
      minutes, gp: minutes > 0 ? 1 : 0,
      stats: s,
    },
  }
}

/**
 * Every line's Z, by the Player Rankings page's own code and default settings
 * (per game, no minimums, equal weights), measured against the season's pool:
 * a night's line is scored like a season line, so the number means the same on
 * a three-game night and a full one, and matches the player report's game Z.
 * Until the season's players have loaded, the pool is the players who logged
 * minutes that night. Highest Z first.
 */
export function slatePlayerValues(values: SlateValues, seasonPlayers?: Player[] | null): SlatePlayerValue[] {
  const { categories } = values
  if (categories.length === 0) return values.players.map(line => ({ ...line, z: 0 }))
  const reverse = new Set(values.reverse_categories)
  const weights = Object.fromEntries(categories.map(c => [c, 1]))
  const config: RankingsConfig = { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights }

  const players = values.players.map(asPlayer)
  const played = players.filter(p => p.stats.minutes > 0)
  const pool = rankingReferencePool(played, config, categories, reverse, seasonPlayers)

  return values.players
    .map((line, i) => ({ ...line, z: pool.length > 0 ? scoreAgainstPool(players[i], pool, 'per_game', weights, categories, reverse) : 0 }))
    .sort((a, b) => b.z - a.z)
}
