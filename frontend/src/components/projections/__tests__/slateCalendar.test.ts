import { describe, expect, it } from 'vitest'
import {
  adjacentSlateDate,
  allowedSlateDates,
  monthHasAllowed,
  slateButtonLabel,
  slateDateFromPick,
} from '../slateCalendar'

describe('slate calendar dates', () => {
  it('keeps only game days, including the live slate', () => {
    expect(allowedSlateDates('2026-12-25', ['2026-12-25', '2026-12-26'], ['2026-12-23'])).toEqual([
      '2026-12-23',
      '2026-12-25',
      '2026-12-26',
    ])
  })

  it('stores the live day as the empty slate value', () => {
    expect(slateDateFromPick('2026-12-25', '2026-12-25')).toBe('')
    expect(slateDateFromPick('2026-12-26', '2026-12-25')).toBe('2026-12-26')
  })

  it('labels the live slate and steps only across game days', () => {
    expect(slateButtonLabel('', '2026-12-25')).toBe('Live · Fri, Dec 25')
    expect(slateButtonLabel('2026-12-27', '2026-12-25')).toBe('Sun, Dec 27')
    expect(adjacentSlateDate(['2026-12-25', '2026-12-27'], '2026-12-25', 1)).toBe('2026-12-27')
    expect(monthHasAllowed(2026, 11, new Set(['2026-12-25']))).toBe(true)
    expect(monthHasAllowed(2026, 10, new Set(['2026-12-25']))).toBe(false)
  })
})
