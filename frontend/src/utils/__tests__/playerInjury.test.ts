import { describe, expect, it } from 'vitest'
import type { InjuryBadgeInfo } from '../../types/injury'
import {
  buildInjurySourceByPlayerName,
  buildInjuryStatusByPlayerName,
  isPlayerInjuryReportUnhealthy,
  isPlayerOutOnInjuryReport,
} from '../playerInjury'

const badge = (player: string, status: string, source: 'report' | 'espn' = 'report'): InjuryBadgeInfo =>
  ({ player, team: '', status, source, injury: '' })

describe('playerInjury (shared injury badges)', () => {
  it('reads statuses from the badges, report or ESPN', () => {
    const map = buildInjuryStatusByPlayerName([badge('Maxime Raynaud', 'Out'), badge('Kawhi Leonard', 'Out', 'espn')])
    expect(isPlayerOutOnInjuryReport({ player_name: 'Maxime Raynaud' }, map)).toBe(true)
    expect(isPlayerOutOnInjuryReport({ player_name: 'Kawhi Leonard' }, map)).toBe(true)
    expect(isPlayerInjuryReportUnhealthy({ player_name: 'Nobody' }, map)).toBe(false)
  })

  it("counts ESPN's Day-To-Day and Suspended as unhealthy", () => {
    const map = buildInjuryStatusByPlayerName([badge('A', 'Day-To-Day', 'espn'), badge('B', 'Suspended', 'espn')])
    expect(isPlayerInjuryReportUnhealthy({ player_name: 'A' }, map)).toBe(true)
    expect(isPlayerInjuryReportUnhealthy({ player_name: 'B' }, map)).toBe(true)
  })

  it('keeps where each status came from', () => {
    const sources = buildInjurySourceByPlayerName([badge('A', 'Out'), badge('B', 'Out', 'espn')])
    expect(sources.get('a')).toBe('report')
    expect(sources.get('b')).toBe('espn')
  })
})
