import { getRawValue, type RankedPlayer, type RankingCategory } from '../../utils/playerRankings'
import type { Player } from '../../types/api'

export type SortCol = 'rank' | 'gain' | 'totalZ' | 'gainZ' | 'gp' | 'min' | RankingCategory | `${RankingCategory}_raw`

export interface RankedRow {
  ranked: RankedPlayer
  rank: number
  /** Places moved versus equal weights. Null when that player has no equal-weight rank. */
  gain?: number | null
  /** Total Z change versus equal weights. */
  gainZ?: number | null
  /** Mean of the players in a grouped trade table. Not a real player. */
  isAverage?: boolean
}

export function playerRankKey(player: { player_id?: number | null; player_name: string }): string {
  return player.player_id != null ? `id:${player.player_id}` : `name:${player.player_name}`
}

/** Short fantasy code. team_id 0 is a free agent or on waivers. */
export function fantasyTeamAbbrev(teamId: number, abbrevById: Map<number, string>): string {
  if (teamId === 0) return 'FA'
  return abbrevById.get(teamId) ?? '—'
}

/** Minutes follow the display mode (total or per game). Shown, never ranked. */
export function minutesValue(ranked: RankedPlayer, displayMode: 'totals' | 'per_game'): number {
  const { minutes, gp } = ranked.player.stats
  if (displayMode === 'totals') return minutes
  return gp > 0 ? minutes / gp : 0
}

/** Signed change versus equal weights. Positive is an improvement. */
export function formatGain(gain: number | null, digits = 0): string {
  if (gain == null) return '—'
  const text = digits > 0 ? Math.abs(gain).toFixed(digits) : String(Math.abs(gain))
  if (gain > 0) return `+${text}`
  if (gain < 0) return `-${text}`
  return digits > 0 ? gain.toFixed(digits) : '0'
}

export function getSortVal(ranked: RankedPlayer, col: SortCol, displayMode: 'totals' | 'per_game'): number {
  if (col === 'totalZ') return ranked.totalZ
  if (col === 'gp') return ranked.player.stats.gp
  if (col === 'min') return minutesValue(ranked, displayMode)
  if (col.endsWith('_raw')) return getRawValue(ranked.player, col.replace('_raw', '') as RankingCategory, displayMode)
  return ranked.zScores[col as RankingCategory]
}

export function sortRankedRows(
  rows: RankedRow[],
  sortCol: SortCol,
  sortAsc: boolean,
  displayMode: 'totals' | 'per_game',
): RankedRow[] {
  return [...rows].sort((a, b) => {
    if (sortCol === 'rank') return sortAsc ? a.rank - b.rank : b.rank - a.rank
    if (sortCol === 'gain' || sortCol === 'gainZ') {
      const aVal = sortCol === 'gain' ? a.gain : a.gainZ
      const bVal = sortCol === 'gain' ? b.gain : b.gainZ
      if (aVal == null && bVal == null) return 0
      if (aVal == null) return 1
      if (bVal == null) return -1
      return sortAsc ? aVal - bVal : bVal - aVal
    }
    const aVal = getSortVal(a.ranked, sortCol, displayMode)
    const bVal = getSortVal(b.ranked, sortCol, displayMode)
    return sortAsc ? aVal - bVal : bVal - aVal
  })
}

export function rankedByPlayer(rows: RankedPlayer[]): Map<string, RankedPlayer> {
  const map = new Map<string, RankedPlayer>()
  for (const row of rows) {
    const player = row.player
    map.set(playerRankKey(player), row)
    const byName = `name:${player.player_name}`
    if (!map.has(byName)) map.set(byName, row)
  }
  return map
}

export function lookupRanked(map: Map<string, RankedPlayer>, player: Pick<Player, 'player_id' | 'player_name'>): RankedPlayer | undefined {
  return map.get(playerRankKey(player)) ?? map.get(`name:${player.player_name}`)
}
