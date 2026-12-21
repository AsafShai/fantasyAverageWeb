import { describe, expect, it } from 'vitest'
import { currentNightPoll, untilNextTip } from '../useCurrentNight'

const TIP = '2026-10-19T23:30Z'
const tipMs = Date.parse(TIP)

describe('current night timing', () => {
  it('waits for the next tip (plus a little) without polling', () => {
    const now = tipMs - 5 * 60 * 60_000
    expect(untilNextTip(TIP, now)).toBe(5 * 60 * 60_000 + 30_000)
    expect(currentNightPoll(TIP, now)).toBe(0)
  })

  it('polls every 2 minutes once the tip is past and the night has not moved', () => {
    expect(currentNightPoll(TIP, tipMs + 60_000)).toBe(120_000)
  })

  it('checks every half hour when no tip is known', () => {
    expect(untilNextTip(null)).toBeNull()
    expect(untilNextTip('not a time')).toBeNull()
    expect(currentNightPoll(null)).toBe(30 * 60_000)
  })
})
