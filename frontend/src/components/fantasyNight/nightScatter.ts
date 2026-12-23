import type { StripAxis, StripDot, TipCell } from './nightStrip'
import { signed, type TipRow } from '../../utils/scatterMap'
import { CATEGORY_LABELS } from '../../utils/playerRankings'
import { DEFAULT_MIN_MINUTES, NIGHT_LINEUP, nightPlayerStatValue, nightPlayerStatZ, playerStatNumber, type NightPlayerRow, type NightPlayerStatView, type NightStatCell } from './fantasyNight'

/*
 * Fantasy Night's player map: every player on one axis, at his value of the
 * picked stat. Pure data here; nightStrip.ts draws it.
 */

export const NIGHT_Z = 'nightZ'
/** ESPN's transparent cut-out, sharp at the chart's sizes. */
const cutoutUrl = (id: string) => `https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${id}.png&w=120&h=87`
/** Stats about how much a player played: more is not better, so they color no dot. */
const VOLUME = new Set(['minutes', 'usage'])

/** Whose players are on the chart: everyone or a roster group. */
export type NightScatterScope = 'all' | 'rostered' | 'started' | 'fa'

export interface NightScatterFilters {
  scope: NightScatterScope
  /** One fantasy team by its key, on top of the scope: a team's starters. Free agents have no team. */
  team?: string | null
  minMinutes: number
}

export interface NightScatterRow extends StripDot {
  row: NightPlayerRow
  /** Among the players on the chart, best first; equal values share a rank. */
  rank: number
}

export interface NightScatter {
  /** Best first. */
  rows: NightScatterRow[]
  axis: StripAxis
  /** Of the players on the chart. */
  average: number
  format(value: number): string
  /** What he really did, beside a category's z-score: "19 REB", "78% 7-9". Null when the value says it already. */
  raw(d: NightScatterRow): string | null
  /** His value beside his name on the chart, with the bare number after a z-score. */
  mark(d: NightScatterRow): string
  /** A pinned player's value and rank. */
  pin(d: NightScatterRow): string
  tipRows(d: NightScatterRow): TipRow[]
  /** Players the filters let through who have no such stat: no free throw taken, no percentage. */
  missing: number
}

export const isCategoryMetric = (metric: string) => metric !== NIGHT_Z && !VOLUME.has(metric)

export function metricLabel(metric: string): string {
  if (metric === NIGHT_Z) return 'Night Z'
  if (metric === 'minutes') return 'MIN'
  if (metric === 'usage') return 'USG%'
  return CATEGORY_LABELS[metric] ?? metric
}

/** The stat's name for the numbers the map shows: "z3PM" for its z-scores, "3PM" for the box score. */
export const mapMetricLabel = (metric: string, values: NightPlayerStatView): string =>
  (values === 'z' && isCategoryMetric(metric) ? `z${metricLabel(metric)}` : metricLabel(metric))

export function inNightScope(row: NightPlayerRow, { scope, team, minMinutes }: NightScatterFilters): boolean {
  if (row.seconds < minMinutes * 60) return false
  if (team && row.fantasyTeam?.key !== team) return false
  switch (scope) {
    case 'all': return true
    case 'rostered': return row.ownership === 'rostered'
    case 'started': return row.ownership === 'rostered' && row.lineup === 'started'
    case 'fa': return row.ownership === 'fa'
  }
}

function clock(seconds: number) {
  const total = Math.round(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const decimals = (step: number) => (step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3)

export function buildNightScatter(players: readonly NightPlayerRow[], metric: string, values: NightPlayerStatView, filters: NightScatterFilters,
                                  markedTeam: string | null, reverseCategories: readonly string[] = []): NightScatter {
  const category = isCategoryMetric(metric)
  const isZ = metric === NIGHT_Z || (category && values === 'z')
  const percent = category && !isZ && metric.endsWith('%')
  const lowIsBest = category && !isZ && reverseCategories.includes(metric)
  const statOf = (row: NightPlayerRow) => row.stats.find(stat => stat.category === metric)
  const valueOf = (row: NightPlayerRow): number | null => {
    if (metric === NIGHT_Z) return row.z
    if (metric === 'minutes') return row.seconds / 60
    if (metric === 'usage') return row.usage
    return isZ ? nightPlayerStatZ(row, statOf(row)) : playerStatNumber(row, metric)
  }
  const format = (v: number) => (isZ ? signed(v, 2) : metric === 'minutes' ? clock(v * 60) : metric === 'usage' ? `${v.toFixed(1)}%`
    : percent ? `${(v * 100).toFixed(1)}%` : String(Number(v.toFixed(1))))

  let missing = 0
  const rows = players.flatMap((row): NightScatterRow[] => {
    if (!inNightScope(row, filters)) return []
    const value = valueOf(row)
    if (value === null || !Number.isFinite(value)) { missing++; return [] }
    const { line } = row
    return [{
      // Nobody plays twice a night, and the same key every night lets a pin follow the player.
      key: line.player_id || line.name, name: line.name, row, value, rank: 0,
      z: VOLUME.has(metric) ? 0 : metric === NIGHT_Z ? row.z : nightPlayerStatZ(row, statOf(row)) ?? 0,
      image: line.player_id ? cutoutUrl(line.player_id) : null,
      marked: markedTeam !== null && row.fantasyTeam?.key === markedTeam,
      lineup: row.fantasyTeam && (row.lineup === 'started' || row.lineup === 'bench') ? row.lineup : null,
    }]
  }).sort((a, b) => (lowIsBest ? a.value - b.value : b.value - a.value) || b.row.z - a.row.z || a.name.localeCompare(b.name))
  rows.forEach((d, i) => { d.rank = i > 0 && rows[i - 1].value === d.value ? rows[i - 1].rank : i + 1 })

  const all = rows.map(d => d.value)
  const average = all.length ? all.reduce((sum, v) => sum + v, 0) / all.length : 0
  const lo = all.length ? Math.min(...all) : 0, hi = all.length ? Math.max(...all) : 1
  // Room at both ends for a photo and a fan of equal values.
  const pad = (hi - lo) * 0.1 || 1
  // A z-score chart is centered on 0, with as much room below it as above; box score numbers have no such middle.
  const reach = Math.max(Math.abs(lo), Math.abs(hi)) * 1.1 || 1
  const label = metricLabel(metric)
  const rawStat = (d: NightScatterRow) => (category && isZ ? statOf(d.row) : undefined)
  const raw = (d: NightScatterRow) => {
    const stat = rawStat(d)
    if (!stat) return null
    return metric.endsWith('%') ? `${nightPlayerStatValue(d.row, stat)} ${stat.sub ?? ''}`.trim() : `${nightPlayerStatValue(d.row, stat)} ${label}`
  }
  const mark = (d: NightScatterRow) => {
    const stat = rawStat(d)
    return stat ? `${format(d.value)} · ${nightPlayerStatValue(d.row, stat)}` : format(d.value)
  }
  return {
    rows, average, format, missing,
    axis: {
      lo: isZ ? -reach : lo - pad, hi: isZ ? reach : hi + pad, zero: isZ, flip: lowIsBest,
      title: mapMetricLabel(metric, values),
      minStep: category && !isZ && !percent ? 1 : 0,
      tick: (v, step) => (percent ? `${(v * 100).toFixed(step >= 0.01 ? 0 : 1)}%` : isZ ? signed(v, decimals(step)) : v.toFixed(decimals(step))),
    },
    raw, mark,
    pin: d => `${mark(d)} · #${d.rank}`,
    // The same lines whatever the map shows; the picked stat adds his place, and a category its own line.
    tipRows: d => {
      const place = (key: string) => (metric === key ? ` (#${d.rank})` : '')
      return [
        ...(category ? [{ k: mapMetricLabel(metric, values), v: `${format(d.value)} (#${d.rank})`, good: d.z >= 0 }] : []),
        { k: 'Night Z', v: signed(d.row.z, 2) + place(NIGHT_Z), good: d.row.z >= 0 },
        { k: 'Minutes', v: clock(d.row.seconds) + place('minutes') },
        { k: 'USG%', v: (d.row.usage === null ? '—' : `${d.row.usage.toFixed(1)}%`) + place('usage') },
      ]
    },
  }
}

/** Fantasy team · NBA team, as the tooltip and tiles show it. */
export function nightOwnerLabel(row: NightPlayerRow): string {
  return row.fantasyTeam?.name ?? (row.ownership === 'fa' ? 'Free agent' : 'Team unknown')
}

/** One stat as a box score writes it: makes and attempts for a percentage. */
export function nightLineStat(stat: NightStatCell): { label: string; value: string } {
  return stat.sub ? { label: metricLabel(stat.category).replace('%', ''), value: stat.sub } : { label: metricLabel(stat.category), value: stat.value }
}

/** The whole night for the player's card, a box per category, points first and shooting last. */
export function nightCells(row: NightPlayerRow, metric: string): TipCell[] {
  const order = (stat: NightStatCell) => (stat.category === 'PTS' ? 0 : stat.category.endsWith('%') ? 2 : 1)
  return [...row.stats].sort((a, b) => order(a) - order(b)).map(stat => ({
    k: stat.sub ? `${stat.sub} ${metricLabel(stat.category).replace('%', '')}` : metricLabel(stat.category),
    v: nightPlayerStatValue(row, stat), z: nightPlayerStatZ(row, stat), on: stat.category === metric,
  }))
}

/** Whether his fantasy team started him; null for a player without one. */
export const nightLineupOf = (row: NightPlayerRow) => (row.fantasyTeam ? NIGHT_LINEUP[row.lineup] : null)

/** What the map is set to. The page keeps it, so it survives a change of date or view. */
export interface NightMapSettings {
  metric: string
  values: NightPlayerStatView
  scope: NightScatterScope
  team: string | null
  /** The fantasy team highlighted on the map; null is the viewer's own. */
  marked: string | null
  minMinutes: number
  pins: ReadonlySet<string>
}

export const DEFAULT_NIGHT_MAP: NightMapSettings = { metric: NIGHT_Z, values: 'z', scope: 'all', team: null, marked: null, minMinutes: DEFAULT_MIN_MINUTES, pins: new Set() }
