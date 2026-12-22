import type { StripAxis, StripDot } from './nightStrip'
import { signed, type TipRow } from '../../utils/scatterMap'
import { CATEGORY_LABELS } from '../../utils/playerRankings'
import { nightPlayerStatValue, nightPlayerStatZ, playerStatNumber, type NightPlayerRow, type NightPlayerStatView, type NightStatCell } from './fantasyNight'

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
                                  myTeamId: number | null, reverseCategories: readonly string[] = []): NightScatter {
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
      mine: myTeamId != null && row.fantasyTeam?.teamId === myTeamId,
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
  return {
    rows, average, format, missing,
    axis: {
      lo: isZ ? -reach : lo - pad, hi: isZ ? reach : hi + pad, zero: isZ, flip: lowIsBest,
      title: category && isZ ? `${label} z-score` : label,
      minStep: category && !isZ && !percent ? 1 : 0,
      tick: (v, step) => (percent ? `${(v * 100).toFixed(step >= 0.01 ? 0 : 1)}%` : isZ ? signed(v, decimals(step)) : v.toFixed(decimals(step))),
    },
    pin: d => `${format(d.value)} · #${d.rank}`,
    tipRows: d => {
      const stat = statOf(d.row)
      const out: TipRow[] = [{ k: isZ && category ? `${label} z-score` : label, v: `${format(d.value)} (#${d.rank})`, ...(VOLUME.has(metric) ? {} : { good: d.z >= 0 }) }]
      if (stat && (isZ || stat.sub)) out.push({ k: label, v: nightPlayerStatValue(d.row, stat) + (stat.sub ? ` (${stat.sub})` : '') })
      if (metric !== NIGHT_Z) out.push({ k: 'Night Z', v: signed(d.row.z, 2), good: d.row.z >= 0 })
      if (metric !== 'minutes') out.push({ k: 'Minutes', v: clock(d.row.seconds) })
      return out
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

/** The whole night in a line: "20 PTS · 5 STL · 7-9 FG", without the zeros. */
export function nightLine(row: NightPlayerRow): string {
  return row.stats.filter(stat => (stat.sub ? !stat.sub.endsWith('-0') : row.line.stats[stat.category] > 0))
    .map(stat => { const { label, value } = nightLineStat(stat); return `${value} ${label}` }).join(' · ') || 'No stats'
}

/** What the map is set to. The page keeps it, so it survives a change of date or view. */
export interface NightMapSettings {
  metric: string
  values: NightPlayerStatView
  scope: NightScatterScope
  team: string | null
  minMinutes: number
  pins: ReadonlySet<string>
}

export const DEFAULT_NIGHT_MAP: NightMapSettings = { metric: NIGHT_Z, values: 'z', scope: 'all', team: null, minMinutes: 0, pins: new Set() }
