import { isStatId, ruleOf, type StatId, type ChartMode, type ChartOption, type ScatterRow } from '../../utils/scatterMap'
import type { FantasyScope } from '../../utils/shootingMap'
import { normalizePlayerName } from '../../utils/playerName'

/** Address and stored choices of the Player Scatter Map. */

export type Pair = [StatId, StatId]

/** The chart each analysis opens with, and returns to: the pair it last showed. */
export const DEFAULT_PAIRS: Record<ChartMode, Pair> = { shooting: ['FG%', 'FGA'], minute: ['MIN', 'PTS'], custom: ['STL', 'BLK'] }

const MODE_RULE: Record<ChartMode, string | null> = { shooting: 'shot', minute: 'rate', custom: null }
export const samePair = (o: ChartOption, cx: StatId, cy: StatId) => (o.x === cx && o.y === cy) || (o.x === cy && o.y === cx)

/** A stored pair, or the analysis' default when it is missing or no longer fits (an older build, a renamed stat). */
export function storedPair(mode: ChartMode, stored: unknown): Pair {
  const pair = (stored as Partial<Record<ChartMode, unknown>> | null)?.[mode]
  if (!Array.isArray(pair) || !isStatId(pair[0]) || !isStatId(pair[1]) || pair[0] === pair[1]) return DEFAULT_PAIRS[mode]
  const kind = MODE_RULE[mode]
  return kind === null || ruleOf(pair[0], pair[1]).kind === kind ? [pair[0], pair[1]] : DEFAULT_PAIRS[mode]
}

export const fmtDay = (s: string) => new Date(s + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/** A threshold box's number, or null when empty or not a number. */
export function parseThreshold(text: string): number | null {
  if (text.trim() === '') return null
  const v = Number(text)
  return Number.isFinite(v) && v > 0 ? v : null
}

/** ?fteam=: a fantasy team id, "fa" (free agents / waivers) or "rostered". */
export function parseFantasyParam(raw: string | null): FantasyScope {
  if (raw === 'rostered') return 'rostered'
  if (raw === 'fa') return 0
  const id = raw ? Number(raw) : NaN
  return Number.isInteger(id) && id > 0 ? id : null
}

export function fantasyParamValue(scope: FantasyScope): string {
  if (scope === null) return ''
  if (scope === 0) return 'fa'
  return String(scope)
}

export function fantasyScopeLabel(scope: FantasyScope, teams: { team_id: number; team_name: string }[]): string | null {
  if (scope === null) return null
  if (scope === 'rostered') return 'Rostered'
  if (scope === 0) return 'Free agents'
  return teams.find(t => t.team_id === scope)?.team_name ?? null
}

/** "2026–27" for a date in that season (seasons start in October). */
export function seasonLabel(day: string | null | undefined): string | null {
  if (!day) return null
  const [y, m] = day.split('-').map(Number)
  const start = m >= 8 ? y : y - 1
  return `${start}–${String(start + 1).slice(2)}`
}

export function byNameExact(rows: ScatterRow[], value: string): boolean {
  const v = normalizePlayerName(value.trim())
  return v !== '' && rows.some(d => normalizePlayerName(d.name) === v)
}
