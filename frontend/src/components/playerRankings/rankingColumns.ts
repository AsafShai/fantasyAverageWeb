export interface RankingColumnChoice {
  id: string
  label: string
}

export interface RankingColumnGroup {
  title: string
  columns: RankingColumnChoice[]
}

export const PLAYER_LOCKS_COLUMN = 'locks'

/** Every rankings column except the rank and the player name, which always stay. */
export function rankingColumnGroups(args: {
  categories: readonly string[]
  label: (category: string) => string
  minutesLabel: string
  showGain: boolean
  includeLocks?: boolean
}): RankingColumnGroup[] {
  const { categories, label, minutesLabel, showGain, includeLocks } = args
  const rankings: RankingColumnChoice[] = []
  if (showGain) rankings.push({ id: 'gain', label: 'Gain #' })
  rankings.push({ id: 'totalZ', label: 'Z' })
  if (showGain) rankings.push({ id: 'gainZ', label: 'Gain Z' })
  return [
    { title: 'Rankings', columns: rankings },
    {
      title: 'Player',
      columns: [
        ...(includeLocks ? [{ id: PLAYER_LOCKS_COLUMN, label: 'Locks' }] : []),
        { id: 'fantasy', label: 'Fantasy' },
        { id: 'team', label: 'Team' },
        { id: 'pos', label: 'Pos' },
        { id: 'min', label: minutesLabel },
        { id: 'gp', label: 'GP' },
      ],
    },
    { title: 'Stats', columns: categories.map(cat => ({ id: `${cat}_raw`, label: label(cat) })) },
    { title: 'Z-scores', columns: categories.map(cat => ({ id: cat, label: `${label(cat)} z` })) },
  ]
}

/** Hides or shows every column in `ids` at once; other hidden columns stay as they were. */
export function setColumnsHidden(current: readonly string[], ids: readonly string[], hide: boolean): string[] {
  const rest = current.filter(id => !ids.includes(id))
  return hide ? [...rest, ...ids] : rest
}
