import { describe, expect, it } from 'vitest'
import { badgeFromStatus, injuryBadgeTitle, slateStatus } from '../injuryBadges'

const row = (over: object) => ({ injury_status: 'Out', injury_source: 'espn' as const, injury_return: '2026-12-27', projection: { counted_out: false }, ...over })

describe('slateStatus', () => {
  it('says when ESPN expects him back, where the minutes take him as playing', () => {
    expect(slateStatus(row({}))).toBe('Back 12/27')
    expect(slateStatus(row({ injury_return: '2027-01-03' }))).toBe('Back 1/3')
  })

  it('keeps the status where he is counted out, or it is not an Out from ESPN with a date', () => {
    expect(slateStatus(row({ projection: { counted_out: true } }))).toBe('Out')
    expect(slateStatus(row({ injury_return: null }))).toBe('Out')
    expect(slateStatus(row({ injury_source: 'report' }))).toBe('Out')
    expect(slateStatus(row({ injury_status: 'Day-To-Day' }))).toBe('Day-To-Day')
    expect(slateStatus(row({ projection: null }))).toBe('Out')
    expect(slateStatus(row({ injury_status: null }))).toBeNull()
  })

  it('tells on hover when ESPN expects him back, and what it lists today', () => {
    const m = row({})
    expect(injuryBadgeTitle(badgeFromStatus('Luka', 'Out', 'espn', m)!)).toBe('Out\nESPN status · expected back 12/27')
    expect(injuryBadgeTitle(badgeFromStatus('Luka', slateStatus(m), 'espn', m)!))
      .toBe('Back 12/27: listed Out today\nESPN status · expected back 12/27')
    expect(injuryBadgeTitle(badgeFromStatus('Luka', 'Out', 'espn')!)).toBe('Out\nESPN status')
  })
})
