import { describe, expect, it } from 'vitest'
import type { InjuryBadgeInfo } from '../../types/injury'
import { buildInjuryBadgeMap, espnReturnBody, injuryBadgeFor, injuryBadgeSourceLine, isEspnReturnStatus, isNbaFreeAgent, sortEspnBadges } from '../injuryBadges'

const badge = (partial: Partial<InjuryBadgeInfo>): InjuryBadgeInfo => ({
  player: 'Kawhi Leonard', team: 'TOR', status: 'Out', source: 'espn', injury: '', ...partial,
})

describe('injury badges', () => {
  it('looks players up by normalized name', () => {
    const map = buildInjuryBadgeMap([badge({ player: 'Nikola Jokić' }), badge({ player: 'Jaren Jackson Jr.' })])
    expect(injuryBadgeFor(map, 'Nikola Jokic')?.player).toBe('Nikola Jokić')
    expect(injuryBadgeFor(map, 'Jaren Jackson')?.player).toBe('Jaren Jackson Jr.')
    expect(injuryBadgeFor(map, 'Someone Else')).toBeNull()
    expect(injuryBadgeFor(map, null)).toBeNull()
  })

  it('names the report time and game for a report badge', () => {
    const line = injuryBadgeSourceLine(badge({
      source: 'report', matchup: 'BOS@NYK', report_time: '2026-12-11T19:15+00:00',
    }))
    expect(line).toBe('NBA report 2:15 PM ET · BOS@NYK')
  })

  it('treats ESPN Out and Day-To-Day as statuses with a return day', () => {
    expect(isEspnReturnStatus('Out', 'espn')).toBe(true)
    expect(isEspnReturnStatus('Day-To-Day', 'espn')).toBe(true)
    expect(isEspnReturnStatus('DAY_TO_DAY', 'espn')).toBe(true)
    expect(isEspnReturnStatus('Suspended', 'espn')).toBe(false)
    expect(isEspnReturnStatus('Out', 'report')).toBe(false)
    expect(espnReturnBody('2026-01-02', { today: '2025-12-31' })).toBe('Expected back Jan 2nd (in 2 days)')
    expect(espnReturnBody('2026-01-02', { today: '2026-01-01' })).toBe('Expected back Jan 2nd (in 1 day)')
    expect(espnReturnBody('2026-01-02', { today: '2026-01-02' })).toBe('Expected back Jan 2nd (today)')
    expect(espnReturnBody('2026-01-02', { today: '2025-12-31', nextGameDate: '2026-01-02' })).toBe('Expected back Jan 2nd (next game)')
    expect(espnReturnBody(null)).toBe('ESPN has not listed a return date')
  })

  it('says why ESPN was used', () => {
    expect(injuryBadgeSourceLine(badge({ reason: 'no_game' }))).toBe('ESPN status · no game, so no NBA report')
    expect(injuryBadgeSourceLine(badge({ reason: 'not_submitted' }))).toBe("ESPN status · team's NBA report not in yet")
    expect(injuryBadgeSourceLine(badge({ reason: null }))).toBe('ESPN status')
  })

  it('sorts the most serious first, then by name', () => {
    const sorted = sortEspnBadges([
      badge({ player: 'B', status: 'Day-To-Day' }),
      badge({ player: 'C', status: 'Out' }),
      badge({ player: 'A', status: 'Out' }),
      badge({ player: 'D', status: 'Suspended' }),
    ])
    expect(sorted.map(b => b.player)).toEqual(['A', 'C', 'D', 'B'])
  })
})

describe('isNbaFreeAgent', () => {
  it('is true only for players on no NBA team', () => {
    expect(isNbaFreeAgent(badge({ team: 'FA', team_name: null }))).toBe(true)
    expect(isNbaFreeAgent(badge({ team: '', team_name: null }))).toBe(true)
    expect(isNbaFreeAgent(badge({ team: 'TOR', team_name: 'Toronto Raptors' }))).toBe(false)
  })
})
