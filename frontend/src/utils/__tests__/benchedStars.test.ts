import { describe, expect, it } from 'vitest'
import type { NextGame, Player } from '../../types/api'
import type { InjuryBadgeInfo } from '../../types/injury'
import { benchedTonight, starsByTeam, type BenchedStarsInput } from '../benchedStars'
import { buildInjuryBadgeMap } from '../injuryBadges'

const TODAY = '2026-12-23'
const game = (date = TODAY): NextGame => ({ game_id: '1', date, start_time: null, opponent_abbreviation: 'LAC', is_home: true })

/** [name, lineup slot, season rank, options] */
type Row = [string, string, number | null, { month?: number; pos?: string[]; pro?: string; team?: number; status?: string }?]

function setup(rows: Row[]): BenchedStarsInput {
  const players = rows.map(([name, , , o = {}], i) => ({
    player_id: i + 1, player_name: name, pro_team: o.pro ?? 'GSW', positions: o.pos ?? ['PG'], team_id: o.team ?? 1, status: 'ONTEAM', stats: {},
  }) as unknown as Player)
  const ranks = (of: (r: Row) => number | null | undefined) =>
    new Map(rows.flatMap((r, i) => { const rank = of(r); return rank ? [[i + 1, { rank }] as const] : [] }))
  return {
    players,
    slots: Object.fromEntries(rows.map(([, slot], i) => [i + 1, slot])),
    nextGames: { GSW: game(), OFF: game('2026-12-24') },
    injuries: buildInjuryBadgeMap(rows.flatMap(([player, , , o]) => o?.status ? [{ player, team: 'GSW', status: o.status, source: 'report', injury: '' } as InjuryBadgeInfo] : [])),
    seasonRanks: ranks(r => r[2]),
    monthRanks: ranks(r => r[3]?.month),
    slateToday: TODAY,
  }
}
const names = (rows: Row[]) => benchedTonight(setup(rows)).map(s => s.player.player_name)
const best = (rows: Row[], top = 50, period: 'any' | 'season' | 'month' = 'any', mine: number | null = null) =>
  starsByTeam(benchedTonight(setup(rows)), top, period, mine).map(t => [t.teamId, ...t.stars.map(s => s.player.player_name)])

describe('benchedTonight', () => {
  it('keeps bench players with a game tonight', () => {
    expect(names([
      ['Benched', 'BE', 10], ['Starting', 'PG', 11], ['Injured slot', 'IR', 12], ['No game', 'BE', 13, { pro: 'OFF' }],
      ['No team', 'BE', 14, { pro: 'FA' }], ['Free agent', 'BE', 15, { team: 0 }],
    ])).toEqual(['Benched'])
  })

  it('leaves out players who are not expected to play, not the uncertain ones', () => {
    expect(names([
      ['Out', 'BE', 10, { status: 'Out' }], ['Doubtful', 'BE', 11, { status: 'Doubtful' }], ['Suspended', 'BE', 12, { status: 'Suspended' }],
      ['Questionable', 'BE', 13, { status: 'Questionable' }], ['Day', 'BE', 14, { status: 'Day-To-Day' }],
    ])).toEqual(['Questionable', 'Day'])
  })

  describe('when every spot he can play is filled', () => {
    // A point guard fits PG, G and the three UTIL spots.
    const lineup = (ranks: number[], first: NonNullable<Row[3]> = {}): Row[] =>
      ['PG', 'G', 'UTIL', 'UTIL', 'UTIL'].map((slot, i) => [`Starter ${i}`, slot, ranks[i], i === 0 ? first : {}])

    it('skips him if they are all about as good', () => {
      expect(names([['Star', 'BE', 20], ...lineup([1, 30, 40, 50, 69])])).toEqual([])
      expect(names([['Star', 'BE', 20], ...lineup([1, 30, 40, 50, 70])])).toEqual(['Star'])
    })

    it('compares the better of the season and 30-day ranks', () => {
      expect(names([['Star', 'BE', 20], ...lineup([200, 30, 40, 50, 60], { month: 15 })])).toEqual([])
      expect(names([['Star', 'BE', 200, { month: 20 }], ...lineup([90, 30, 40, 50, 60])])).toEqual(['Star'])
    })

    it('counts a starter who does not play tonight as a free spot', () => {
      expect(names([['Star', 'BE', 20], ...lineup([1, 2, 3, 4, 5], { pro: 'OFF' })])).toEqual(['Star'])
      expect(names([['Star', 'BE', 20], ...lineup([1, 2, 3, 4, 5], { status: 'Out' })])).toEqual(['Star'])
    })

    it('ignores spots he cannot play, and other teams', () => {
      expect(names([['Star', 'BE', 20], ...lineup([1, 2, 3, 4, 5]), ['Bad center', 'C', 300, { pos: ['C'] }]])).toEqual([])
      expect(names([['Star', 'BE', 20], ...lineup([1, 2, 3, 4, 5]).slice(1), ['Elsewhere', 'PG', 1, { team: 2 }]])).toEqual(['Star'])
    })
  })
})

describe('starsByTeam', () => {
  const rows: Row[] = [
    ['Season star', 'BE', 5, { month: 80, team: 1 }], ['Month star', 'BE', 90, { month: 3, team: 2 }],
    ['Neither', 'BE', 51, { month: 60, team: 3 }], ['Second', 'BE', 40, { team: 2 }],
  ]

  it('takes either period by default, or one of them', () => {
    expect(best(rows)).toEqual([[2, 'Month star', 'Second'], [1, 'Season star']])
    expect(best(rows, 50, 'season')).toEqual([[1, 'Season star'], [2, 'Second']])
    expect(best(rows, 50, 'month')).toEqual([[2, 'Month star']])
    expect(best(rows, 75)).toHaveLength(3)
  })

  it('puts my team first', () => {
    expect(best(rows, 75, 'any', 3).map(([id]) => id)).toEqual([3, 2, 1])
  })
})
