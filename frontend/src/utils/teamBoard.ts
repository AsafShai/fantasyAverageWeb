import type { CSSProperties } from 'react'
import type { Player, RosterDayStats } from '../types/api'
import { isBench, lineupSlotOrder, type StarterTotals } from './rosterDay'
import type { rosterTotals } from './teamRoster'
import { SLOT_MULTIPLICITY, SLOT_NAMES } from './slotProjection'
import { rosterStatHeatStyle } from './teamRosterStatMeta'

/** Rows, columns, cells and sorting of the Team page's players table, for the desktop and the phone. */

/**
 * night: one night that has been played or is on. ahead: a night still to come.
 * period: 7, 15, 30 days, the season, or picked dates.
 */
export type BoardView = 'night' | 'ahead' | 'period'

// ── columns ─────────────────────────────────────────────────────────────

export const STAT_KEYS = [
  'z', 'minutes', 'usg_pct', 'fg_percentage', 'ft_percentage', 'three_pm', 'reb', 'ast', 'stl', 'blk', 'pts',
] as const
export type StatKey = (typeof STAT_KEYS)[number]

export const STAT_LABEL: Record<StatKey, string> = {
  z: 'Z', minutes: 'MIN', usg_pct: 'USG%', fg_percentage: 'FG%', ft_percentage: 'FT%',
  three_pm: '3PM', reb: 'REB', ast: 'AST', stl: 'STL', blk: 'BLK', pts: 'PTS',
}

/** What a screen reader says for the short names. */
export const STAT_NAME: Record<StatKey, string> = {
  z: 'Z score', minutes: 'Minutes', usg_pct: 'Usage', fg_percentage: 'Field goals', ft_percentage: 'Free throws',
  three_pm: 'Threes', reb: 'Rebounds', ast: 'Assists', stl: 'Steals', blk: 'Blocks', pts: 'Points',
}

/** One night shows shots made, so its columns say FG and FT; a period leads with the percentage. */
export const statLabel = (key: StatKey, view: BoardView) =>
  view === 'night' && (key === 'fg_percentage' || key === 'ft_percentage') ? STAT_LABEL[key].slice(0, 2) : STAT_LABEL[key]

const STAT_CATEGORY: Partial<Record<StatKey, string>> = {
  fg_percentage: 'FG%', ft_percentage: 'FT%', three_pm: '3PM', reb: 'REB', ast: 'AST', stl: 'STL', blk: 'BLK', pts: 'PTS',
}

/** The columns of the categories with weight 0: they do not count in the Z. */
export function puntedStats(weights: Readonly<Record<string, number>> | undefined): ReadonlySet<StatKey> {
  return new Set(STAT_KEYS.filter(key => weights?.[STAT_CATEGORY[key] ?? ''] === 0))
}

/** Sorting keys besides the stats; `lineup_slot` is ESPN's lineup order, the way the page opens. */
export type SortKey = StatKey | 'lineup_slot' | 'rank' | 'gp' | 'rank_last_15' | 'rank_season'

const VIEW_SORTS: Record<BoardView, readonly string[]> = {
  night: STAT_KEYS,
  ahead: ['rank_last_15', 'rank_season'],
  period: ['rank', 'gp', ...STAT_KEYS],
}

export interface BoardSort {
  key: SortKey
  dir: 'asc' | 'desc'
}

/** The sort a view can really do; null is lineup order. */
export function boardSort(view: BoardView, key: string | null, dir: 'asc' | 'desc'): BoardSort | null {
  return key && VIEW_SORTS[view].includes(key) ? { key: key as SortKey, dir } : null
}

/** A rank is best when it is low; everything else starts from the most. */
export const firstDir = (key: SortKey): 'asc' | 'desc' => (key.startsWith('rank') ? 'asc' : 'desc')

/** Best first, then the other way round, then back to the lineup. */
export function nextSort(current: BoardSort | null, key: SortKey): BoardSort {
  if (current?.key !== key) return { key, dir: firstDir(key) }
  if (current.dir === firstDir(key)) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return { key: 'lineup_slot', dir: 'asc' }
}

/** Rows without a value go last either way. */
export function sortBoard<R>(rows: readonly R[], valueOf: (row: R) => number | null | undefined, dir: 'asc' | 'desc'): R[] {
  const sign = dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const av = valueOf(a), bv = valueOf(b)
    if (av == null || bv == null) return av == null ? (bv == null ? 0 : 1) : -1
    return sign * (av - bv)
  })
}

// ── rows ────────────────────────────────────────────────────────────────

export interface SlotRow<P> {
  key: string
  slot: string
  bench: boolean
  /** Null: nobody is in this lineup slot. */
  player: P | null
}

/** The lineup as ESPN lists it, empty slots included, then the bench and IR. */
export function lineupRows<P extends { lineup_slot?: string | null }>(
  players: readonly P[], idOf: (player: P) => string,
): SlotRow<P>[] {
  const waiting = [...players].sort((a, b) => lineupSlotOrder(a.lineup_slot) - lineupSlotOrder(b.lineup_slot))
  const take = (slot: string) => {
    const at = waiting.findIndex(p => p.lineup_slot === slot)
    return at < 0 ? null : waiting.splice(at, 1)[0]
  }
  const rows: SlotRow<P>[] = SLOT_NAMES.flatMap(slot =>
    Array.from({ length: SLOT_MULTIPLICITY[slot] }, (_, i) => {
      const player = take(slot)
      return { key: player ? idOf(player) : `${slot}-${i}`, slot, bench: false, player }
    }))
  const left = waiting.map(player => {
    const slot = player.lineup_slot ?? 'BE'
    return { key: idOf(player), slot, bench: isBench(slot), player }
  })
  return [...rows, ...left.filter(row => !row.bench), ...left.filter(row => row.bench)]
}

// ── cells ───────────────────────────────────────────────────────────────

export interface StatCell {
  text: string
  /** Second line of the shooting cells: "31.8%" for one night, "6.1/18.4" for a period. */
  sub?: string
}

export type StatCells = Partial<Record<StatKey, StatCell>>

const one = (value: number) => value.toFixed(1)

/** "31.8", and "100" rather than "100.0". */
export function percent(made: number, attempted: number): string {
  return attempted > 0 ? one((made / attempted) * 100).replace(/^100\.0$/, '100') : '–'
}

const shotCell = (made: number, attempted: number): StatCell =>
  ({ text: `${made}/${attempted}`, ...(attempted > 0 ? { sub: `${percent(made, attempted)}%` } : {}) })

/** One night's line, or the starters' together. Z and usage are added by the caller. */
export function nightCells(line: RosterDayStats | StarterTotals): StatCells {
  return {
    minutes: { text: String(Math.round(line.minutes)) },
    fg_percentage: shotCell(line.fgm, line.fga),
    ft_percentage: shotCell(line.ftm, line.fta),
    three_pm: { text: String(line.three_pm) },
    reb: { text: String(line.reb) },
    ast: { text: String(line.ast) },
    stl: { text: String(line.stl) },
    blk: { text: String(line.blk) },
    pts: { text: String(line.pts) },
  }
}

export function nightValue(line: RosterDayStats, key: StatKey): number | null {
  if (key === 'fg_percentage') return line.fga > 0 ? line.fgm / line.fga : null
  if (key === 'ft_percentage') return line.fta > 0 ? line.ftm / line.fta : null
  return key === 'z' || key === 'usg_pct' ? null : line[key]
}

const COUNTED = ['minutes', 'three_pm', 'reb', 'ast', 'stl', 'blk', 'pts'] as const

/** A period's numbers: per game with one decimal, or whole totals. `perGame` numbers are already divided. */
function periodCells(per: (key: (typeof COUNTED)[number] | 'fgm' | 'fga' | 'ftm' | 'fta') => number, show: (n: number) => string): StatCells {
  const shots = (made: 'fgm' | 'ftm', attempted: 'fga' | 'fta'): StatCell => ({
    text: percent(per(made), per(attempted)),
    sub: `${show(per(made))}/${show(per(attempted))}`,
  })
  return {
    ...Object.fromEntries(COUNTED.map(key => [key, { text: show(per(key)) }])),
    fg_percentage: shots('fgm', 'fga'),
    ft_percentage: shots('ftm', 'fta'),
  }
}

const whole = (value: number) => String(Math.round(value))

export function playerPeriodCells({ stats }: Player, perGame: boolean): StatCells {
  const games = perGame ? Math.max(stats.gp, 1) : 1
  return periodCells(key => stats[key] / games, perGame ? one : whole)
}

/** The team's line above a period: the players' average, or their sum. */
export function teamPeriodCells(totals: ReturnType<typeof rosterTotals>, perGame: boolean): StatCells {
  return periodCells(key => totals[key], perGame ? one : whole)
}

export function periodValue({ stats }: Player, key: StatKey, perGame: boolean): number | null {
  if (key === 'z' || key === 'usg_pct' || stats.gp <= 0) return null
  if (key === 'fg_percentage' || key === 'ft_percentage') return stats[key]
  return perGame ? stats[key] / stats.gp : stats[key]
}

/** Every category's colour for one line, from its Z per category. */
export function heatStyles(zByCategory: Readonly<Record<string, number>> | null | undefined, dark: boolean): Partial<Record<StatKey, CSSProperties>> {
  if (!zByCategory) return {}
  const styles: Partial<Record<StatKey, CSSProperties>> = {}
  for (const [key, category] of Object.entries(STAT_CATEGORY) as [StatKey, string][]) {
    const style = rosterStatHeatStyle(zByCategory[category], dark)
    if (style) styles[key] = style
  }
  return styles
}

/** Players' Z together, each by the games he played. */
export function weightedZ(players: readonly { z: number | null | undefined; gp: number }[]): number | null {
  const counted = players.filter((p): p is { z: number; gp: number } => p.z != null && p.gp > 0)
  const games = counted.reduce((sum, p) => sum + p.gp, 0)
  return games > 0 ? counted.reduce((sum, p) => sum + p.z * p.gp, 0) / games : null
}

/** "+0.70", "−1.16", and never "−0.00". */
export function zText(z: number): string {
  const text = Math.abs(z).toFixed(2)
  if (Number(text) === 0) return text
  return `${z > 0 ? '+' : '−'}${text}`
}

export type ZTone = 'up' | 'flat' | 'down'
export const zTone = (z: number): ZTone => (z >= 0.5 ? 'up' : z <= -0.5 ? 'down' : 'flat')

export const splitName = (name: string) => {
  const at = name.indexOf(' ')
  return at < 0 ? { first: '', last: name } : { first: name.slice(0, at), last: name.slice(at + 1) }
}
