import type { SlatePlayerValue, BoxTeamTotals } from '../../../types/boxScore'

/** Columns and row colours of the box score. */

/** Names, marks and small figures of the box score. */

export type PlayerValues = Map<string, SlatePlayerValue>

export const BOX_LINE_COLUMNS: { key: keyof BoxTeamTotals; label: string }[] = [
  { key: 'min', label: 'MIN' },
  { key: 'usg', label: 'USG%' },
  { key: 'pts', label: 'PTS' },
  { key: 'fg', label: 'FG' },
  { key: 'fg3', label: '3PT' },
  { key: 'ft', label: 'FT' },
  { key: 'reb', label: 'REB' },
  { key: 'ast', label: 'AST' },
  { key: 'tov', label: 'TO' },
  { key: 'stl', label: 'STL' },
  { key: 'blk', label: 'BLK' },
  { key: 'oreb', label: 'OREB' },
  { key: 'dreb', label: 'DREB' },
  { key: 'pf', label: 'PF' },
  { key: 'plus_minus', label: '+/−' },
]

export const MINE_ROW = 'bg-tint-blue'
export const MINE_EDGE = 'shadow-mine'

export function isMine(ids: ReadonlySet<string> | undefined, playerId: string | number | null | undefined): boolean {
  return Boolean(ids && playerId != null && playerId !== '' && ids.has(String(playerId)))
}
