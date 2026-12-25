import type { MinutesMoverItem, UsageRoleItem, RegressionStatItem, RegressionStat, RegressionMode, RegressionPlayerGroup, CategoryMoverItem, CategoryStatItem } from '../types/api'

/**
 * Tabs, filters and sort keys of the Trends page, shared by the desktop
 * tables (components/trends) and the phone layout (mobile/trends).
 */

export type TabKey = 'minutes' | 'usage' | 'categories' | 'shooting-season' | 'shooting-form'
export type Ownership = 'all' | 'fa' | 'rostered'

export const TABS: [TabKey, string, string][] = [
  ['minutes', 'Minutes Movers', 'Who is playing more or fewer minutes than their season average'],
  ['usage', 'Usage & Role', 'Whose share of their team’s possessions has moved'],
  ['categories', 'Categories', 'Whose per-game output in your league’s counting categories (PTS, REB, AST, 3PM, STL, BLK, TO) has moved'],
  ['shooting-season', 'Shooting · Season', "Whose season shooting line is out of step with their history — the number that will look different by the time you trade them."],
  ['shooting-form', 'Shooting · Form', "Who is genuinely shooting above or below their own level right now, judged against everything outside the recency window. Small samples are filtered out by significance, not by a fixed attempt count."],
]

export const TAB_MODE: Partial<Record<TabKey, RegressionMode>> = {
  'shooting-season': 'season',
  'shooting-form': 'form',
}

export const ALL_POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C']

export const BASELINE_OPTIONS: [number, string, string][] = [
  [2, 'Prior 2 seasons', 'Measured against the two seasons before this one, attempt-weighted. Bigger sample, survives one fluky year, but slow to accept a genuine change in the shooter.'],
  [1, 'Last season only', 'Measured against last season alone. Reacts faster to a real change, noisier for low-volume shooters.'],
]

// mode='form' only: no prior seasons at all, so the window is judged against
// this season alone. Right when a player's level has genuinely moved (new role,
// new team, second-year jump) and his older seasons no longer describe him.
export const FORM_BASELINE_OPTIONS: [number, string, string][] = [
  [0, 'This season', 'The window measured against the rest of this season only. Follows a player whose level has actually changed; ignores who he used to be.'],
  ...BASELINE_OPTIONS.map(([v, l, h]) => [v, l, `${h} Pooled with this season up to the window.`] as [number, string, string]),
]

export const OWNERSHIP_OPTIONS: [Ownership, string][] = [
  ['all', 'All players'],
  ['fa', 'Free agents'],
  ['rostered', 'Rostered'],
]

export interface Filters {
  nameFilter: string
  position: string | null
  /** Phone: any-of several positions (empty/absent = all). */
  positions?: string[]
  minG15: number
  ownership: Ownership
  fantasyTeam: string | null
}

export interface SharedFilterable {
  player_name: string
  position: string
  fantasy_status: string
  games_last_15d: number
}

export function passesShared<T extends SharedFilterable>(
  row: T,
  { nameFilter, position, positions, minG15, ownership, fantasyTeam }: Filters
): boolean {
  if (position && row.position !== position) return false
  if (positions?.length && !positions.includes(row.position)) return false
  if (row.games_last_15d < minG15) return false
  if (ownership === 'fa' && row.fantasy_status !== 'FA') return false
  if (ownership === 'rostered' && row.fantasy_status === 'FA') return false
  if (fantasyTeam && row.fantasy_status !== fantasyTeam) return false
  if (nameFilter.trim() && !row.player_name.toLowerCase().includes(nameFilter.trim().toLowerCase())) return false
  return true
}

export const MIN_SORT_VAL: Record<string, (r: MinutesMoverItem) => number | string> = {
  player: r => r.player_name,
  team: r => r.pro_team,
  pos: r => r.position,
  season: r => r.season_mpg,
  l5: r => r.l5_mpg,
  delta: r => r.delta_mpg,
  gp: r => r.season_gp,
  g15: r => r.games_last_15d,
}

export const USG_SORT_VAL: Record<string, (r: UsageRoleItem) => number | string> = {
  player: r => r.player_name,
  team: r => r.pro_team,
  season: r => r.season_usg,
  l5: r => r.l5_usg,
  delta: r => r.delta_usg,
  dmpg: r => r.delta_mpg,
  g15: r => r.games_last_15d,
}

export interface CategoryRow {
  item: CategoryMoverItem
  stat: CategoryStatItem
}

/** Categories tab: the players whose change in `cat` is worth listing. */
export function flaggedRows(items: CategoryMoverItem[], cat: string): CategoryRow[] {
  return items.flatMap(item => {
    const stat = item.stats.find(s => s.cat === cat)
    return stat?.flagged ? [{ item, stat }] : []
  })
}

export const CAT_SORT_VAL: Record<string, (r: CategoryRow) => number | string> = {
  player: r => r.item.player_name,
  team: r => r.item.pro_team,
  season: r => r.stat.season_avg,
  l5: r => r.stat.window_avg,
  delta: r => r.stat.delta,
  dmpg: r => r.item.window_mpg - r.item.season_mpg,
  g15: r => r.item.games_last_15d,
}

export const REG_SORT_VAL: Record<string, (s: RegressionStatItem) => number | string> = {
  stat: s => s.stat,
  cur: s => s.current_pct,
  base: s => s.baseline_pct,
  dev: s => s.dev,
  att: s => s.attempts_per_game,
  z: s => Math.abs(s.z ?? 0),  // magnitude, so an ice-cold stretch ranks with a red-hot one
  impact: s => normalizeDelta(s),  // the signed value "If it normalizes" shows: gains first, losses last
  // Shooting · Season only; a row without a value (NaN) always sorts last
  sigma: s => s.sigma ?? NaN,  // "How unusual": the luck test, signed (hot first)
  making: s => s.shot_making ?? NaN,  // "Makes vs league": FG% rows with ESPN shots
}

/** Shooting · Season: |σ| under the board's normal range (luck alone, about 7 times in 8). */
export function isNormalSwing(s: RegressionStatItem, k = 1.5): boolean {
  return s.sigma != null && Math.abs(s.sigma) < k
}

/** Sort key of the "If it normalizes" column on both shooting tabs (desktop and phone). */
export const NORMALIZES_COL = 'impact'

export const MAKES_LABEL: Record<RegressionStat, string> = { '3P%': '3PM', 'FT%': 'FTM', 'FG%': 'FGM' }

// Expected change in makes per game if the stat snaps back to the baseline, at
// current attempt volume — same unit for all three stats so they compare.
export function normalizeDelta(stat: RegressionStatItem): number {
  return (-stat.dev / 100) * stat.attempts_per_game
}

export const WINDOW_OPTIONS = [7, 15, 30] as const

export type StatFilter = 'all' | RegressionStat

/**
 * Shooting tabs: one group per player (stats inside a group worst first),
 * groups ordered by the sort column. A stat column sorts each group by its
 * most extreme stat.
 */
export function sortRegressionGroups(
  items: RegressionPlayerGroup[],
  filters: Filters,
  statFilter: StatFilter,
  sortCol: string,
  sortAsc: boolean,
  isForm: boolean,
  hideNormalBelow: number | null = null,
): { group: RegressionPlayerGroup; stats: RegressionStatItem[]; key: number | string }[] {
  const filtered = items
    .filter(g => passesShared(g, filters))
    .map(g => ({
      ...g,
      stats: g.stats.filter(s => (statFilter === 'all' || s.stat === statFilter)
        && (hideNormalBelow == null || !isNormalSwing(s, hideNormalBelow))),
    }))
    .filter(g => g.stats.length > 0)

  const getVal = REG_SORT_VAL[sortCol] ?? REG_SORT_VAL.dev
  const identityCol = sortCol === 'stat' ? false : ['player', 'team', 'g15'].includes(sortCol)

  const withKey = filtered.map(g => {
    const sortedStats = [...g.stats].sort((a, b) => (
      isForm ? b.drift_score - a.drift_score : Math.abs(b.dev) - Math.abs(a.dev)
    ))
    let key: number | string
    if (identityCol) {
      key = sortCol === 'player' ? g.player_name : sortCol === 'team' ? g.pro_team : g.games_last_15d
    } else {
      const mag = (s: RegressionStatItem) => { const v = Math.abs(getVal(s) as number); return Number.isNaN(v) ? -1 : v }
      const extreme = sortedStats.reduce((best, s) => (mag(s) > mag(best) ? s : best), sortedStats[0])
      key = getVal(extreme)
    }
    return { group: g, stats: sortedStats, key }
  })

  withKey.sort((a, b) => {
    const an = typeof a.key === 'number' && Number.isNaN(a.key)
    const bn = typeof b.key === 'number' && Number.isNaN(b.key)
    if (an || bn) return an === bn ? 0 : an ? 1 : -1  // no value: last either way
    const cmp = typeof a.key === 'string' ? a.key.localeCompare(b.key as string) : (a.key as number) - (b.key as number)
    return sortAsc ? cmp : -cmp
  })

  return withKey
}

/** Rows that pass the shared filters, ordered by one of the tab's sort keys. */
export function filterAndSort<T>(
  rows: T[],
  pass: (row: T) => boolean,
  getVal: (row: T) => number | string,
  asc: boolean,
): T[] {
  return rows.filter(pass).sort((a, b) => {
    const av = getVal(a), bv = getVal(b)
    const cmp = typeof av === 'string' ? av.localeCompare(bv as string) : (av as number) - (bv as number)
    return asc ? cmp : -cmp
  })
}
