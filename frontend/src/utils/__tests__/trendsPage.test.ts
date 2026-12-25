import { describe, expect, it } from 'vitest'
import type { CategoryMoverItem } from '../../types/api'
import { addDaysIso, customWindowError, eligibilityText, minGamesChoices } from '../trendsPage'
import { flaggedRows } from '../trendsShared'

describe('custom window', () => {
  it('moves a date across a month end, both ways', () => {
    expect(addDaysIso('2026-10-30', 3)).toBe('2026-11-02')
    expect(addDaysIso('2026-11-02', -3)).toBe('2026-10-30')
  })

  it('accepts 5 to 60 days and says what is wrong otherwise', () => {
    expect(customWindowError(5, '2026-11-02')).toBeNull()
    expect(customWindowError(60, '2026-11-02')).toBeNull()
    expect(customWindowError(1, '2026-11-02')).toMatch(/^That's 1 day —/)
    expect(customWindowError(61, '2026-11-02')).toMatch(/^That's 61 days — pick a start between 5 and 60 days/)
  })
})

describe('minGamesChoices', () => {
  it('runs from the floor to the nights played', () => {
    expect(minGamesChoices(2, 2, 5, 15)).toEqual([2, 3, 4, 5])
  })
  it('guesses every other night without data, and keeps the saved value on offer', () => {
    expect(minGamesChoices(0, 0, null, 7)).toEqual([0, 1, 2, 3, 4])
    expect(minGamesChoices(0, 3, 1, 7)).toEqual([0, 1, 2, 3])
  })
})

describe('eligibilityText', () => {
  const at = { windowDays: 15, category: 'PTS' as const }
  it('names the gates of the active tab', () => {
    expect(eligibilityText({ ...at, movers: { min_season_gp: 10, min_window_gp: 2 } }))
      .toBe('Shows players with 10+ games this season and 2+ in the last 15 days.')
    expect(eligibilityText({ ...at, categories: { min_season_gp: 10, min_window_gp: 2, min_delta: { PTS: 3 } } }))
      .toContain('a change of 3.0+ PTS per game')
    const shooting = { min_window_attempts: 10, min_baseline_attempts: 40, min_season_attempts: { '3P%': 50, 'FT%': 60, 'FG%': 200 } }
    expect(eligibilityText({ ...at, shooting: { ...shooting, mode: 'form' } })).toContain('10+ shots in the last 15 days and 40+ before that')
    expect(eligibilityText({ ...at, shooting: { ...shooting, mode: 'season' } })).toContain('50+ threes, 60+ free throws or 200+ field goals')
  })
  it('says nothing before the data is in', () => {
    expect(eligibilityText(at)).toBeNull()
  })
})

describe('flaggedRows', () => {
  it('keeps the players whose change in that category is flagged', () => {
    const item = (player_id: number, flagged: boolean) => ({
      player_id, stats: [{ cat: 'PTS', season_avg: 10, window_avg: 14, delta: 4, flagged }],
    }) as unknown as CategoryMoverItem
    expect(flaggedRows([item(1, true), item(2, false)], 'PTS').map(r => r.item.player_id)).toEqual([1])
    expect(flaggedRows([item(1, true)], 'REB')).toEqual([])
  })
})
