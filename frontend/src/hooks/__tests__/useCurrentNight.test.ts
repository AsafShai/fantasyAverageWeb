import { describe, expect, it } from 'vitest'
import { untilNextTip } from '../useCurrentNight'

const TIP = '2026-10-19T23:30Z'
const tipMs = Date.parse(TIP)

describe('untilNextTip', () => {
  it('waits until just past the next tip', () => {
    expect(untilNextTip(TIP, tipMs - 5 * 60 * 60_000)).toBe(5 * 60 * 60_000 + 5_000)
  })

  it('asks right away when the tip is already past', () => {
    expect(untilNextTip(TIP, tipMs + 60_000)).toBe(0)
  })

  it('waits for nothing when no tip is known', () => {
    expect(untilNextTip(null)).toBeNull()
    expect(untilNextTip('not a time')).toBeNull()
  })
})
