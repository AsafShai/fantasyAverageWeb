import type { SlotUsage } from '../types/api'
import {
  projectSlot,
  slotStatus,
  SLOT_MULTIPLICITY,
  SLOT_NAMES,
  type PaceContext,
  type SlotName,
  type SlotProjection,
  type SlotStatus,
  canColor,
} from './slotProjection'

/** Min spread (games per slot vs NBA pace) before calling it a two-sided imbalance. */
export const SLOT_SPREAD_IMBALANCE = 8
export const SLOT_PAIR_BEHIND = 5
export const SLOT_PAIR_AHEAD = 5

/** Whole games vs NBA pace before the Used bar tints orange, then red. */
export const PACE_GAP_WARN_GAMES = 3
export const PACE_GAP_RED_GAMES = 5

export type PaceBarLevel = 'on' | 'warn' | 'red'

export function paceBarLevel(behindGames: number | null, aheadGames: number | null): PaceBarLevel {
  const gap = Math.max(behindGames ?? 0, aheadGames ?? 0)
  if (gap >= PACE_GAP_RED_GAMES) return 'red'
  if (gap >= PACE_GAP_WARN_GAMES) return 'warn'
  return 'on'
}

/** Games short of column cap, normalized to one roster slot (UTIL ÷ 3). */
export function projectedShortPerSlot(shortGames: number | null, slot: SlotName): number | null {
  if (shortGames == null || shortGames < 1) return null
  return shortGames / SLOT_MULTIPLICITY[slot]
}

/** Projected column severity uses per-slot short (11 on UTIL ≈ 3.7/slot, not worse than 4 on PG). */
export function projectedShortBarLevel(shortGames: number | null, slot: SlotName): PaceBarLevel {
  const perSlot = projectedShortPerSlot(shortGames, slot)
  if (perSlot == null) return 'on'
  if (perSlot >= PACE_GAP_RED_GAMES) return 'red'
  return 'warn'
}

export type SlotAlertLevel = 'none' | 'watch' | 'action' | 'urgent'

export interface SlotRowAnalysis {
  slot: SlotName
  projection: SlotProjection
  status: SlotStatus
  /** Per-slot games used minus NBA avg pace. */
  paceDelta: number
  behindGames: number | null
  aheadGames: number | null
  severity: number
}

/** Min whole games off pace before a slot appears in fill/avoid guidance (±1–2 stays out). */
export const PACE_GUIDANCE_MIN_GAMES = 3

/** Spread ≤ this (fullest vs emptiest slot vs NBA pace) — no balance alert. */
export const SPREAD_BALANCE_OK_MAX = 3

export interface SlotGuidanceChip {
  slot: SlotName
  games: number
}

export interface SlotUsageGuidancePlan {
  fillFirst: SlotGuidanceChip[]
  avoidIfPossible: SlotGuidanceChip[]
}

export interface SlotBalancePresentation {
  level: Exclude<SlotAlertLevel, 'none'>
  title: string
  detail: string | null
}

export interface SlotUsageAnalysis {
  rows: SlotRowAnalysis[]
  spread: number | null
  rebalance: boolean
  /** Overall row urgency (caps + pace); use balance for slot-shift messaging. */
  level: SlotAlertLevel
  balance: SlotBalancePresentation | null
  guidance: SlotUsageGuidancePlan
  /** @deprecated use guidance.fillFirst slots */
  preferFill: SlotName[]
  /** @deprecated use guidance.avoidIfPossible slots */
  easeOff: SlotName[]
  paceLabel: string | null
}

function roundAheadBehind(used: number, avgPace: number): { behind: number | null; ahead: number | null; delta: number } {
  const delta = used - avgPace
  const behind = Math.round(avgPace - used)
  const ahead = Math.round(used - avgPace)
  return {
    delta,
    behind: behind > 0 ? behind : null,
    ahead: ahead > 0 ? ahead : null,
  }
}

function rowSeverity(status: SlotStatus, behind: number | null, ahead: number | null): number {
  let s = 0
  if (status.lost) s += 200 + status.lost
  if (status.short) s += 80 + status.short
  if (behind) s += 30 + behind
  if (ahead) s += 12 + ahead
  return s
}

function pickLevel(rows: SlotRowAnalysis[], rebalance: boolean): SlotAlertLevel {
  const maxLost = Math.max(0, ...rows.map(r => r.status.lost ?? 0))
  const maxShort = Math.max(0, ...rows.map(r => r.status.short ?? 0))
  const maxBehind = Math.max(0, ...rows.map(r => r.behindGames ?? 0))

  if (maxLost >= 1 || maxShort >= 5) return 'urgent'
  if (rebalance || maxShort >= 1 || maxBehind >= 5) return 'action'
  if (maxBehind >= 1 || rows.some(r => (r.aheadGames ?? 0) >= 3)) return 'watch'
  return 'none'
}

function listSlots(slots: SlotName[]): string {
  if (slots.length === 0) return ''
  if (slots.length === 1) return slots[0]
  if (slots.length === 2) return `${slots[0]} and ${slots[1]}`
  return `${slots.slice(0, -1).join(', ')}, and ${slots[slots.length - 1]}`
}

function wholePaceGames(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null
  const n = Math.round(value)
  return n > 0 ? n : null
}

export function buildSlotUsageGuidancePlan(rows: SlotRowAnalysis[]): SlotUsageGuidancePlan {
  const fillFirst = rows
    .map(r => ({ slot: r.slot, games: wholePaceGames(r.behindGames) }))
    .filter((c): c is SlotGuidanceChip => c.games != null && c.games >= PACE_GUIDANCE_MIN_GAMES)
    .sort((a, b) => b.games - a.games || a.slot.localeCompare(b.slot))
  const avoidIfPossible = rows
    .map(r => ({ slot: r.slot, games: wholePaceGames(r.aheadGames) }))
    .filter((c): c is SlotGuidanceChip => c.games != null && c.games >= PACE_GUIDANCE_MIN_GAMES)
    .sort((a, b) => b.games - a.games || a.slot.localeCompare(b.slot))
  return { fillFirst, avoidIfPossible }
}

function chipsLine(label: string, chips: SlotGuidanceChip[], sign: '−' | '+'): string | null {
  if (chips.length === 0) return null
  const items = chips.map(c => `${c.slot} (${sign}${c.games})`).join(', ')
  return `${label}: ${items}`
}

/** Whether ESPN sent any slot numbers for the team. */
export const hasSlotUsage = (usage: Record<string, SlotUsage> | null | undefined): usage is Record<string, SlotUsage> => !!usage && Object.keys(usage).length > 0

export function hasSlotUsageGuidance(plan: SlotUsageGuidancePlan): boolean {
  return plan.fillFirst.length > 0 || plan.avoidIfPossible.length > 0
}

/** How urgently the manager should shift games between slots (not cap projection copy). */
export function computeSlotBalancePresentation(
  spread: number | null,
  rebalance: boolean,
  guidance: SlotUsageGuidancePlan,
): SlotBalancePresentation | null {
  if (!hasSlotUsageGuidance(guidance)) return null

  const maxBehind = Math.max(0, ...guidance.fillFirst.map(c => c.games))
  const maxAhead = Math.max(0, ...guidance.avoidIfPossible.map(c => c.games))
  const spreadGames = spread == null ? 0 : Math.round(spread)

  if (spreadGames <= SPREAD_BALANCE_OK_MAX) return null

  let level: 'action' | 'urgent' | null = null
  if (
    rebalance &&
    (spreadGames >= SLOT_SPREAD_IMBALANCE + 4 || maxBehind >= 7 || maxAhead >= 10)
  ) {
    level = 'urgent'
  } else if (
    rebalance ||
    spreadGames >= SLOT_SPREAD_IMBALANCE ||
    maxBehind >= PACE_GAP_RED_GAMES ||
    maxAhead >= PACE_GAP_RED_GAMES
  ) {
    level = 'action'
  }

  if (!level) return null

  const titles: Record<'action' | 'urgent', string> = {
    action: 'Needs slot rebalance',
    urgent: 'Must rebalance slots',
  }

  let detail: string | null = null
  if (spreadGames > 0) {
    detail = `${spreadGames}-game highest gap between slots`
  } else if (maxBehind > 0 || maxAhead > 0) {
    detail = `Up to ${Math.max(maxBehind, maxAhead)} off pace in one slot`
  }

  return { level, title: titles[level], detail }
}

export function analyzeSlotUsage(
  slotUsage: Record<string, SlotUsage>,
  ctx: PaceContext,
): SlotUsageAnalysis {
  const avgPace = typeof ctx.avgPace === 'number' && ctx.avgPace > 0 ? ctx.avgPace : null
  const colored = canColor(ctx)

  const rows: SlotRowAnalysis[] = SLOT_NAMES.map(slot => {
    const usage = slotUsage[slot]
    const projection = usage ? projectSlot(usage.games_used, slot, ctx) : null
    const status = projection ? slotStatus(projection, slot, ctx) : { behindPace: null, short: null, lost: null }
    const { delta, behind, ahead } =
      projection && avgPace != null ? roundAheadBehind(projection.used, avgPace) : { delta: 0, behind: null, ahead: null }
    const behindGames = wholePaceGames(status.behindPace ?? behind)
    const aheadGames = colored ? wholePaceGames(ahead) : null
    return {
      slot,
      projection: projection!,
      status,
      paceDelta: delta,
      behindGames,
      aheadGames,
      severity: usage && projection ? rowSeverity(status, behindGames, aheadGames) : 0,
    }
  }).filter(r => slotUsage[r.slot])

  const guidance = buildSlotUsageGuidancePlan(rows)
  const preferFill = guidance.fillFirst.map(c => c.slot)
  const easeOff = guidance.avoidIfPossible.map(c => c.slot)

  if (!colored || avgPace == null || rows.length === 0) {
    return {
      rows,
      spread: null,
      rebalance: false,
      level: 'none',
      balance: null,
      guidance,
      preferFill,
      easeOff,
      paceLabel: null,
    }
  }

  const deltas = rows.map(r => r.paceDelta)
  const spread = Math.max(...deltas) - Math.min(...deltas)
  const worstBehind = Math.min(...deltas)
  const worstAhead = Math.max(...deltas)
  const rebalance =
    spread >= SLOT_SPREAD_IMBALANCE && worstBehind <= -SLOT_PAIR_BEHIND && worstAhead >= SLOT_PAIR_AHEAD

  const level = pickLevel(rows, rebalance)
  const balance = computeSlotBalancePresentation(spread, rebalance, guidance)

  rows.sort((a, b) => b.severity - a.severity || a.slot.localeCompare(b.slot))

  return {
    rows,
    spread,
    rebalance,
    level,
    balance,
    guidance,
    preferFill,
    easeOff,
    paceLabel: `NBA pace ${avgPace.toFixed(1)} · same benchmark as Rankings`,
  }
}

/** Plain-language fallback (screen readers, copy); UI uses structured blocks. */
export function slotUsageHintBody(analysis: SlotUsageAnalysis): string {
  const lines: string[] = []
  if (analysis.balance) {
    lines.push(analysis.balance.title)
    if (analysis.balance.detail) lines.push(analysis.balance.detail)
  }
  const fill = chipsLine('Fill', analysis.guidance.fillFirst, '−')
  const avoid = chipsLine('Too many', analysis.guidance.avoidIfPossible, '+')
  if (fill) lines.push(fill)
  if (avoid) lines.push(avoid)
  if (fill || avoid) lines.push('Unless must-start or heavy game nights.')
  return lines.length > 0 ? lines.join('\n') : 'Review slot usage vs NBA pace.'
}

export function slotUsageHintTitle(analysis: SlotUsageAnalysis): string {
  if (analysis.balance) return analysis.balance.title
  const { guidance } = analysis
  if (guidance.fillFirst.length > 0 && guidance.avoidIfPossible.length > 0) {
    return 'Fill some slots · too many in others'
  }
  if (guidance.fillFirst.length > 0) {
    return `Fill first: ${listSlots(guidance.fillFirst.slice(0, 3).map(c => c.slot))}`
  }
  if (guidance.avoidIfPossible.length > 0) {
    return `Too many: ${listSlots(guidance.avoidIfPossible.slice(0, 3).map(c => c.slot))}`
  }
  return 'Slot usage vs NBA pace'
}