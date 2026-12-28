import type { CategoryWeights } from './categoryWeights'
import type { Player, PlayerGameLogGame, PlayerGameLogResponse } from '../types/api'
import { gameZ } from '../components/boxScores/slateValues'

// Columns and formatting for a player's game log (profile, phone and desktop).

export const COUNT_COLS: { key: 'minutes' | 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'tov' | 'pf' | 'plus_minus'; label: string; strong?: boolean; signed?: boolean }[] = [
  { key: 'minutes', label: 'MIN' },
  { key: 'pts', label: 'PTS', strong: true },
  { key: 'reb', label: 'REB' },
  { key: 'ast', label: 'AST' },
  { key: 'stl', label: 'STL' },
  { key: 'blk', label: 'BLK' },
  { key: 'tov', label: 'TO' },
  { key: 'pf', label: 'PF' },
  { key: 'plus_minus', label: '+/−', signed: true },
]

export const SHOT_COLS: { made: 'fgm' | 'fg3m' | 'ftm'; att: 'fga' | 'fg3a' | 'fta'; label: string }[] = [
  { made: 'fgm', att: 'fga', label: 'FG' },
  { made: 'fg3m', att: 'fg3a', label: '3P' },
  { made: 'ftm', att: 'fta', label: 'FT' },
]

/** A counting column's number for one game. Fouls come from the game's category
 * numbers, so they are null when the server sent none. */
export function countValue(game: PlayerGameLogGame, key: (typeof COUNT_COLS)[number]['key']): number | null {
  return key === 'pf' ? game.stats?.PF ?? null : game[key]
}

export function whole(n: number | null): string {
  if (n == null) return '—'
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

export function signed(n: number): string {
  const text = whole(n)
  return n > 0 ? `+${text}` : text
}

export function shotLine(made: number, att: number): string {
  return `${whole(made)}-${whole(att)}`
}

export function shotPct(made: number, att: number): string {
  if (att <= 0) return '—'
  return `${((made / att) * 100).toFixed(1)}%`
}

/** This game's usage, one decimal. Blank when the game has no rate. */
export function usageText(value: number | null | undefined): string {
  if (value == null) return '—'
  return `${value.toFixed(1)}%`
}

/** Unweighted mean of the games that have a usage rate, matching Trends. */
export function meanUsage(games: PlayerGameLogGame[]): string {
  const known = games.map((game) => game.usg).filter((value): value is number => value != null)
  if (known.length === 0) return '—'
  return usageText(known.reduce((sum, value) => sum + value, 0) / known.length)
}

export function mean(games: PlayerGameLogGame[], key: (typeof COUNT_COLS)[number]['key']): string {
  const known = games.map((game) => countValue(game, key)).filter((value): value is number => value != null)
  if (known.length === 0) return '—'
  const value = known.reduce((sum, n) => sum + n, 0) / known.length
  return key === 'plus_minus' ? signed(Number(value.toFixed(1))) : value.toFixed(1)
}

export function record(games: PlayerGameLogGame[]): string {
  let wins = 0
  let losses = 0
  for (const game of games) {
    if (game.team_pts == null || game.opp_pts == null || game.team_pts === game.opp_pts) continue
    if (game.team_pts > game.opp_pts) wins += 1
    else losses += 1
  }
  if (wins + losses === 0) return '—'
  return `${wins}–${losses}`
}

/** The game's numbers keyed by category code, the same dict the box score scores.
 * An older server sends no per-game `stats`: the columns the log already has stand in. */
export function gameLineStats(game: PlayerGameLogGame): Record<string, number> {
  if (game.stats && Object.keys(game.stats).length > 0) return game.stats
  return {
    MIN: game.minutes, PTS: game.pts, REB: game.reb, AST: game.ast, STL: game.stl, BLK: game.blk, TO: game.tov,
    '3PM': game.fg3m, '3PA': game.fg3a, FGM: game.fgm, FGA: game.fga, FTM: game.ftm, FTA: game.fta,
    'FG%': game.fga > 0 ? game.fgm / game.fga : 0,
    'FT%': game.fta > 0 ? game.ftm / game.fta : 0,
    '3P%': game.fg3a > 0 ? game.fg3m / game.fg3a : 0,
  }
}

/**
 * This player's Z for each game he played, measured against the season's pool:
 * the number the box score shows for that game, under the same category weights. Empty without the season's
 * players.
 */
export function zByGame(data: PlayerGameLogResponse | undefined, seasonPlayers?: Player[] | null, weights?: CategoryWeights): Map<string, number> {
  const map = new Map<string, number>()
  if (!data?.categories?.length || !seasonPlayers?.length) return map
  for (const game of data.games) {
    if (game.minutes <= 0) continue
    const z = gameZ(gameLineStats(game), seasonPlayers, data.categories, data.reverse_categories ?? [], weights)
    if (z != null) map.set(game.game_id, z)
  }
  return map
}

/** Mean of the Zs this player has for these games, or null when none were scored. */
export function averageZ(games: { game_id: string }[], zs: Map<string, number>): number | null {
  const known = games.map((game) => zs.get(game.game_id)).filter((z): z is number => z != null)
  if (known.length === 0) return null
  return known.reduce((sum, z) => sum + z, 0) / known.length
}

export type GameLogSortKey = 'date' | 'opp' | 'z' | 'usg' | 'team' | (typeof COUNT_COLS)[number]['key'] | (typeof SHOT_COLS)[number]['label']

export interface GameLogSort {
  key: GameLogSortKey
  dir: 'asc' | 'desc'
}

export const GAME_LOG_SORT_DEFAULT: GameLogSort = { key: 'date', dir: 'desc' }

/** First click on a stat is high → low. Opponent and fantasy team start A → Z. Date starts newest first. */
export function toggleGameLogSort(current: GameLogSort, key: GameLogSortKey): GameLogSort {
  if (current.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return { key, dir: key === 'opp' || key === 'team' ? 'asc' : 'desc' }
}

function shotRate(game: PlayerGameLogGame, label: (typeof SHOT_COLS)[number]['label']): number | null {
  const col = SHOT_COLS.find((shot) => shot.label === label)
  if (!col || game[col.att] <= 0) return null
  return game[col.made] / game[col.att]
}

function countKey(key: GameLogSortKey): key is (typeof COUNT_COLS)[number]['key'] {
  return COUNT_COLS.some((col) => col.key === key)
}

function sortValue(game: PlayerGameLogGame, key: GameLogSortKey, zs: Map<string, number>): number | string | null {
  if (key === 'date') return game.game_date
  if (key === 'opp') return game.opponent
  if (key === 'team') return game.fantasy?.fantasy_team_name || game.fantasy?.fantasy_team || null
  if (key === 'z') return zs.get(game.game_id) ?? null
  if (key === 'usg') return game.usg ?? null
  if (key === 'FG' || key === '3P' || key === 'FT') return shotRate(game, key)
  if (countKey(key)) return countValue(game, key)
  return null
}

/**
 * Sort a season's games. A missing Z or foul count, or a shooting line with no
 * attempts, stays at the bottom either way. Equal values keep the newer game first.
 */
export function sortGameLog(games: PlayerGameLogGame[], zs: Map<string, number>, sort: GameLogSort): PlayerGameLogGame[] {
  const sign = sort.dir === 'asc' ? 1 : -1
  return [...games].sort((a, b) => {
    const av = sortValue(a, sort.key, zs)
    const bv = sortValue(b, sort.key, zs)
    if (av == null || bv == null) {
      if (av == null && bv == null) return b.game_date.localeCompare(a.game_date) || b.game_id.localeCompare(a.game_id)
      return av == null ? 1 : -1
    }
    const cmp = typeof av === 'string' && typeof bv === 'string' ? av.localeCompare(bv) : Number(av) - Number(bv)
    if (cmp !== 0) return cmp * sign
    return b.game_date.localeCompare(a.game_date) || b.game_id.localeCompare(a.game_id)
  })
}

export function logDate(iso: string): { weekday: string; day: string } {
  const date = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(date.getTime())) return { weekday: '', day: iso }
  return {
    weekday: date.toLocaleDateString(undefined, { weekday: 'short' }),
    day: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
  }
}
