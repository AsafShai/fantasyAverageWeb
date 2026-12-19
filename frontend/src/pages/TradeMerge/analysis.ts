import type { Player } from '../../types/api'
import { PERCENTAGE_CATEGORIES, getRawValue, type RankingCategory } from '../../utils/playerRankings'
import { groupAverage, groupValue, type ScoredPlayer } from '../../components/rosterLab/rosterMath'
import { FA, activeMoves, type Deal, type LaneId } from './dealModel'

/** Who counts on one team's roster, before and after the deal. Everyone counts unless unticked. */
export interface TeamCounts {
  /** Roster players that do not count before the deal (and so, by default, after). */
  off: string[]
  /** Players that do not count after the deal. */
  afterOff: string[]
  /** Players left out before the deal that count after it. */
  afterOn: string[]
}

export const NO_COUNTS: TeamCounts = { off: [], afterOff: [], afterOn: [] }

export type ImpactMode = 'average' | 'total'

export interface HeldRow {
  player: ScoredPlayer
  joins: boolean
  counted: boolean
}

export interface ImpactRow {
  cat: RankingCategory
  before: number
  after: number
  /** 1 the roster gets better, -1 worse, 0 the same. */
  change: 1 | 0 | -1
  delta: number
  punted: boolean
  zBefore: number | null
  zAfter: number | null
}

export interface TeamImpact {
  teamId: number
  roster: ScoredPlayer[]
  leaving: ScoredPlayer[]
  joining: ScoredPlayer[]
  before: ScoredPlayer[]
  held: HeldRow[]
  after: ScoredPlayer[]
  rows: ImpactRow[]
  won: number
  lost: number
  even: number
  sizeBefore: number
  sizeAfter: number
  avgZBefore: number | null
  avgZAfter: number | null
  /** The user unticked someone on this team. */
  changed: boolean
}

const mean = (values: number[]) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null)

/** False for a rostered player with no game in the period: listed, but scored as nothing and counted in no average. */
export const playedInPeriod = (s: ScoredPlayer) => s.player.has_data !== false && s.player.stats.gp > 0

/** Players on a fantasy team's roster, best first. */
export const rosterOf = (scored: ScoredPlayer[], teamId: number) =>
  scored.filter(s => s.player.status === 'ONTEAM' && s.player.team_id === teamId)

/**
 * A team's roster before and after the deal, category by category: average per
 * player (or the players added up) of the players who count. Higher after wins
 * the category; a punted category (weight 0) counts as neither.
 */
export function teamImpact(opts: {
  teamId: number
  deal: Deal
  scored: ScoredPlayer[]
  byKey: Map<string, ScoredPlayer>
  counts: TeamCounts
  categories: RankingCategory[]
  reverseCategories: Set<RankingCategory>
  weights: Record<string, number>
  mode: ImpactMode
  /** Total Z with the current weights. */
  totalZ: (s: ScoredPlayer) => number
}): TeamImpact {
  const { teamId, deal, scored, byKey, counts, categories, reverseCategories, weights, mode, totalZ } = opts
  const moves = activeMoves(deal)
  const roster = rosterOf(scored, teamId)
  const outKeys = new Set(moves.filter(m => m.from === teamId).map(m => m.key))
  const leaving = roster.filter(s => outKeys.has(s.key))
  const joining = moves.filter(m => m.to === teamId).flatMap(m => {
    const found = byKey.get(m.key)
    return found ? [found] : []
  })
  const off = new Set(counts.off)
  const afterOff = new Set(counts.afterOff)
  const afterOn = new Set(counts.afterOn)
  // A player with no game in the period has no per-game numbers, so he counts on neither side.
  const before = roster.filter(s => !off.has(s.key) && playedInPeriod(s))
  const held: HeldRow[] = [
    ...joining.map(player => ({ player, joins: true, counted: playedInPeriod(player) && !afterOff.has(player.key) })),
    ...roster.filter(s => !outKeys.has(s.key)).map(player => ({
      player,
      joins: false,
      counted: playedInPeriod(player) && (off.has(player.key) ? afterOn.has(player.key) : !afterOff.has(player.key)),
    })),
  ]
  const after = held.filter(h => h.counted).map(h => h.player)
  const read = mode === 'total' ? groupValue : groupAverage
  const decimals = mode === 'total' ? 1 : 2
  const zOf = (players: ScoredPlayer[], cat: RankingCategory) => {
    if (!players.length) return null
    const sum = players.reduce((s, p) => s + (p.zScores[cat] ?? 0), 0)
    return mode === 'total' ? sum : sum / players.length
  }
  let won = 0
  let lost = 0
  let even = 0
  const rows: ImpactRow[] = categories.map(cat => {
    const b = read(before, cat)
    const a = read(after, cat)
    const steps = PERCENTAGE_CATEGORIES.has(cat) ? 1000 : 10 ** decimals
    const diff = Math.round(a * steps) - Math.round(b * steps)
    const better = reverseCategories.has(cat) ? -diff : diff
    const change: 1 | 0 | -1 = better > 0 ? 1 : better < 0 ? -1 : 0
    const punted = (weights[cat] ?? 1) === 0
    if (!punted) {
      if (change > 0) won++
      else if (change < 0) lost++
      else even++
    }
    return { cat, before: b, after: a, change, delta: diff / steps, punted, zBefore: zOf(before, cat), zAfter: zOf(after, cat) }
  })
  return {
    teamId,
    roster,
    leaving,
    joining,
    before,
    held,
    after,
    rows,
    won,
    lost,
    even,
    sizeBefore: roster.length,
    sizeAfter: roster.length - leaving.length + joining.length,
    avgZBefore: mean(before.map(totalZ)),
    avgZAfter: mean(after.map(totalZ)),
    changed: counts.off.length + counts.afterOff.length + counts.afterOn.length > 0,
  }
}

/** Ticking a player in "Who counts": before or after. */
export function toggleCount(counts: TeamCounts, key: string, side: 'before' | 'after', countedNow: boolean, wasOffBefore: boolean): TeamCounts {
  const without = (list: string[]) => list.filter(k => k !== key)
  if (side === 'before') {
    return countedNow ? { ...counts, off: [...without(counts.off), key] } : { ...counts, off: without(counts.off) }
  }
  if (wasOffBefore) {
    return countedNow ? { ...counts, afterOn: without(counts.afterOn) } : { ...counts, afterOn: [...without(counts.afterOn), key] }
  }
  return countedNow ? { ...counts, afterOff: [...without(counts.afterOff), key] } : { ...counts, afterOff: without(counts.afterOff) }
}

/** "→ Team" / "→ Waivers" / "Waits". */
export function destinationText(to: LaneId | null, teamName: (id: number) => string): string {
  if (to == null) return 'Waits'
  return `→ ${to === FA ? 'Waivers' : teamName(to)}`
}

/** "PG/SG · 24.1 PTS, 5.2 REB, 6.3 AST". */
export function statLine(player: Player): string {
  const pg = (cat: string) => getRawValue(player, cat, 'per_game').toFixed(1)
  return `${player.positions.join('/')} · ${pg('PTS')} PTS, ${pg('REB')} REB, ${pg('AST')} AST`
}

/** A per-game number in a category as the side lists show it. */
export function perGameText(player: Player, cat: RankingCategory): string {
  const value = getRawValue(player, cat, 'per_game')
  return PERCENTAGE_CATEGORIES.has(cat) ? (value * 100).toFixed(1) : value.toFixed(1)
}

/** +1.23 / −0.40 / 0.00 */
export function signedZ(z: number): string {
  return Math.abs(z) < 0.005 ? '0.00' : `${z >= 0 ? '+' : '−'}${Math.abs(z).toFixed(2)}`
}
