import { describe, expect, it } from 'vitest'
import { analyzeSlotUsage, paceBarLevel, projectedShortBarLevel, slotUsageHintBody } from '../slotUsageAnalysis'
import { SLOT_NAMES } from '../slotProjection'
import type { SlotUsage } from '../../types/api'

function usage(games_used: number): SlotUsage {
  return { games_used, cap: 82, remaining: 82 - games_used }
}

const midSeason = { avgPace: 50, gameDaysLeft: 40, gameDaysElapsed: 40 }

describe('analyzeSlotUsage', () => {
  it('returns none when NBA pace is below the colour threshold', () => {
    const slot_usage = Object.fromEntries(SLOT_NAMES.map(s => [s, usage(5)]))
    const result = analyzeSlotUsage(slot_usage, { avgPace: 5, gameDaysLeft: 100, gameDaysElapsed: 5 })
    expect(result.level).toBe('none')
    expect(result.balance).toBeNull()
  })

  it('flags rebalance when spread is wide and one slot is behind and another ahead', () => {
    const slot_usage = {
      PG: usage(44),
      SF: usage(56),
    }
    const result = analyzeSlotUsage(slot_usage, midSeason)
    expect(result.rebalance).toBe(true)
    expect(result.level).not.toBe('none')
    expect(result.guidance.fillFirst.some(c => c.slot === 'PG')).toBe(true)
    expect(result.guidance.avoidIfPossible.some(c => c.slot === 'SF')).toBe(true)
    expect(result.balance?.title).toMatch(/rebalance slots/i)
    expect(result.balance?.detail).toMatch(/gap between slots/i)
  })

  it('guidance chips use whole games, not float noise from UTIL normalization', () => {
    const slot_usage = {
      F: { games_used: 17, cap: 82, remaining: 65 },
      UTIL: { games_used: 53, cap: 248, remaining: 195 },
    }
    const result = analyzeSlotUsage(slot_usage, { avgPace: 24.2, gameDaysLeft: 112, gameDaysElapsed: 24 })
    for (const chip of [...result.guidance.fillFirst, ...result.guidance.avoidIfPossible]) {
      expect(chip.games).toBe(Math.round(chip.games))
      expect(String(chip.games)).not.toMatch(/\./)
    }
  })

  it('omits ±2-game slots from fill/avoid guidance', () => {
    const slot_usage = {
      PG: usage(48),
      SF: usage(52),
    }
    const result = analyzeSlotUsage(slot_usage, midSeason)
    expect(result.guidance.fillFirst).toHaveLength(0)
    expect(result.guidance.avoidIfPossible).toHaveLength(0)
  })

  it('adds the must-start note only when a slot is too far ahead of pace', () => {
    const both = analyzeSlotUsage({ PG: usage(44), SF: usage(56) }, midSeason)
    expect(slotUsageHintBody(both)).toContain('Too many')
    expect(slotUsageHintBody(both)).toContain('Unless must-start or heavy game nights.')

    const fillOnly = analyzeSlotUsage({ PG: usage(44), SF: usage(50) }, midSeason)
    expect(fillOnly.guidance.fillFirst.length).toBeGreaterThan(0)
    expect(fillOnly.guidance.avoidIfPossible).toHaveLength(0)
    expect(slotUsageHintBody(fillOnly)).not.toContain('Unless must-start or heavy game nights.')
  })

  it('skips balance alert when spread is 3 games or less', () => {
    const slot_usage = {
      PG: usage(49),
      SF: usage(51),
    }
    const result = analyzeSlotUsage(slot_usage, midSeason)
    expect(result.spread).toBeLessThanOrEqual(3)
    expect(result.balance).toBeNull()
  })

  it('projectedShortBarLevel uses per-slot short (UTIL column ÷ 3)', () => {
    expect(projectedShortBarLevel(null, 'PG')).toBe('on')
    expect(projectedShortBarLevel(11, 'UTIL')).toBe('warn')
    expect(projectedShortBarLevel(15, 'UTIL')).toBe('red')
    expect(projectedShortBarLevel(4, 'F')).toBe('warn')
    expect(projectedShortBarLevel(5, 'F')).toBe('red')
  })

  it('paceBarLevel escalates for behind or ahead gaps', () => {
    expect(paceBarLevel(2, null)).toBe('on')
    expect(paceBarLevel(3, null)).toBe('warn')
    expect(paceBarLevel(5, null)).toBe('red')
    expect(paceBarLevel(null, 6)).toBe('red')
  })
})