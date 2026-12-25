import type { HeatmapData, Team } from '../types/api'
import { orderCategories } from './statOrder'

export interface SortedHeatmapData {
  teams: Team[]
  categories: string[]
  data: number[][]
  normalized_data: number[][]
  ranks_data: number[][]
}

/**
 * The League Analytics heatmap as shown: columns in the app-wide stat order (the backend
 * sends ESPN's settings order), rows by team name or by one category, or as sent.
 */
export function orderHeatmap(heatmap: HeatmapData, sortBy: string | null, order: 'asc' | 'desc'): SortedHeatmapData {
  const categories = orderCategories(heatmap.categories)
  const columns = categories.map(c => heatmap.categories.indexOf(c))
  const pick = (rows: number[][] | undefined, i: number) => {
    const row = rows?.[i]
    return row ? columns.map(c => row[c]) : []
  }
  const rows = heatmap.teams.map((team, i) => ({
    team,
    data: pick(heatmap.data, i),
    normalized: pick(heatmap.normalized_data, i),
    ranks: pick(heatmap.ranks_data, i),
  }))
  const column = sortBy === null ? -1 : categories.indexOf(sortBy)
  const sign = order === 'asc' ? 1 : -1
  if (sortBy === 'team') {
    const name = (row: (typeof rows)[number]) => row.team.team_name.toLowerCase()
    rows.sort((a, b) => sign * (name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : 0))
  } else if (column >= 0) {
    rows.sort((a, b) => sign * ((a.data[column] ?? 0) - (b.data[column] ?? 0)))
  }
  return {
    teams: rows.map(r => r.team),
    categories,
    data: rows.map(r => r.data),
    normalized_data: rows.map(r => r.normalized),
    ranks_data: rows.map(r => r.ranks),
  }
}
