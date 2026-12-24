import type { PlayerStatKey } from '../types/api'

/** The stats of the player page's Stats tab, in order. */
export const PLAYER_STAT_ROWS: { key: PlayerStatKey; label: string; isPct?: boolean }[] = [
  { key: 'minutes', label: 'MIN' },
  { key: 'fgm', label: 'FGM' },
  { key: 'fga', label: 'FGA' },
  { key: 'fg_percentage', label: 'FG%', isPct: true },
  { key: 'ftm', label: 'FTM' },
  { key: 'fta', label: 'FTA' },
  { key: 'ft_percentage', label: 'FT%', isPct: true },
  { key: 'three_pm', label: '3PM' },
  { key: 'reb', label: 'REB' },
  { key: 'ast', label: 'AST' },
  { key: 'stl', label: 'STL' },
  { key: 'blk', label: 'BLK' },
  { key: 'pts', label: 'PTS' },
  { key: 'gp', label: 'GP' },
]

export function formatPlayerStat(value: number, isPct?: boolean): string {
  if (isPct) return `${(value * 100).toFixed(1)}%`
  if (Number.isInteger(value)) return String(value)
  return value.toFixed(1)
}
