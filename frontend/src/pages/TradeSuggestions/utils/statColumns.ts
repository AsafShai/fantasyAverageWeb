interface StatColumn {
  key: 'fg_percentage' | 'ft_percentage' | 'three_pm' | 'reb' | 'ast' | 'stl' | 'blk' | 'pts' | 'gp'
  label: string
  /** Also shown on a narrow screen. */
  mobile: boolean
  isPercentage?: boolean
  isGamesPlayed?: boolean
}

export const STAT_COLUMNS: StatColumn[] = [
  { key: 'fg_percentage', label: 'FG%', mobile: false, isPercentage: true },
  { key: 'ft_percentage', label: 'FT%', mobile: false, isPercentage: true },
  { key: 'three_pm', label: '3PM', mobile: false },
  { key: 'reb', label: 'REB', mobile: true },
  { key: 'ast', label: 'AST', mobile: true },
  { key: 'stl', label: 'STL', mobile: false },
  { key: 'blk', label: 'BLK', mobile: false },
  { key: 'pts', label: 'PTS', mobile: true },
  { key: 'gp', label: 'GP', mobile: false, isGamesPlayed: true },
]
