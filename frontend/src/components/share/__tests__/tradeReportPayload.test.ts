import { describe, expect, it } from 'vitest'
import { overrideKey } from '../../../utils/leagueActivity'
import { buildTradeReport, signedFixed, tradeReportContentKey, tradeReportMessage } from '../tradeReportPayload'
import { INPUT, TRADE } from './tradeReportFixture'

const report = () => buildTradeReport(INPUT)!

describe('buildTradeReport', () => {
  it('dates the trade and how long the report covers', () => {
    expect(report().date).toBe('Nov 9, 2026')
    expect(report().span).toBe('52 days on · through Dec 31')
  })

  it('lists each side best rank first, a player with no games last', () => {
    const [a, b] = report().sides
    expect(a.players.map(p => [p.name, p.rank?.place])).toEqual([['Davion Mitchell', 19], ['Julius Randle', 48], ['Alex Sarr', 154]])
    expect(b.players.map(p => [p.name, p.rank?.place])).toEqual([['Jamal Shead', 137], ['Evan Mobley', 165], ['Isaiah Jackson', undefined]])
  })

  it('gives each side its games, per-game line and the categories it leads', () => {
    const [a, b] = report().sides
    expect([a.abbrev, a.name, a.gp]).toEqual(['NUM1', 'Dorelit', 7])
    expect([b.abbrev, b.name, b.gp]).toEqual(['HHT', 'Trust the process', 15])
    expect(a.categories.map(c => c.value)).toEqual(['48.9', '80.0', '2.0', '4.6', '5.7', '1.3', '0.4', '19.1'])
    expect(b.categories.map(c => c.value)).toEqual(['46.8', '58.0', '1.4', '6.7', '4.0', '0.7', '0.5', '13.9'])
    expect(a.categories.filter(c => c.win).map(c => c.label)).toEqual(['FG%', 'FT%', '3PM', 'AST', 'STL', 'PTS'])
    expect(b.categories.filter(c => c.win).map(c => c.label)).toEqual(['REB', 'BLK'])
  })

  it('weights a side\'s average z by the games each player played', () => {
    const [a, b] = report().sides
    expect(a.avgZ).toBeCloseTo((-0.17 * 1 + 1 * 2 + 0.53 * 4) / 7, 6)
    expect(b.avgZ).toBeCloseTo((-0.16 * 12 + -0.03 * 3) / 15, 6)
  })

  it('lists what each side got: games, then a category a line with its total and its part of the bar', () => {
    const { rows } = report()
    expect(rows.map(row => row.label)).toEqual(['GP', 'FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'])
    expect(rows[0]).toEqual({ label: 'GP', values: ['7', '15'], notes: ['', ''], share: 7 / 22, lead: null, z: [null, null] })
    expect(rows[1]).toMatchObject({ values: ['48.9', '46.8'], notes: ['46/94', '74/158'] })
    expect(rows[2]).toMatchObject({ values: ['80.0', '58.0'], notes: ['28/35', '40/69'] })
    expect(rows[8]).toMatchObject({ values: ['19.1', '13.9'], notes: ['134', '209'] })
    expect(rows[8].share).toBeCloseTo((134 / 7) / (134 / 7 + 209 / 15), 6)
  })

  it('says what became of each player and what to keep in mind', () => {
    const [a, b] = report().sides
    expect(a.players[2].pills).toEqual([{ tone: 'traded', label: 'Traded on Nov 20' }, { tone: 'warn', label: 'Small sample' }])
    // The trade he left in is not in the list: no date to give.
    expect(a.players[0].pills[0]).toEqual({ tone: 'traded', label: 'Traded on' })
    expect(b.players[1].pills).toEqual([{ tone: 'roster', label: 'Still on roster' }, { tone: 'warn', label: 'Missed games' }])
    expect(b.players[2].pills).toEqual([{ tone: 'released', label: 'Released Nov 9' }])
    expect(b.players[0].pills.map(p => p.label)).toEqual(['Released Nov 13', 'To NUM1 Nov 16', 'Small sample'])
    expect(buildTradeReport({ ...INPUT, seasonOver: true })!.sides[1].players[1].pills[0].label).toBe('On roster at season end')
  })

  it('gives a player his dates, rank, z and per-game line, and none of them without games', () => {
    const [a, b] = report().sides
    expect(a.players[1]).toMatchObject({ meta: 'Nov 9 – Nov 19 · 4 of 4 games', rank: { place: 48, of: 300 }, z: 0.53 })
    expect(a.players[1].stats.map(s => s.value)).toEqual(['51.6', '81.0', '2.0', '3.5', '3.8', '1.5', '0.3', '22.3'])
    // No free throws: a dash, not 0.0.
    expect(a.players[2].stats[1]).toEqual({ label: 'FT%', value: '—' })
    expect(b.players[2]).toMatchObject({ meta: 'Nov 9 · no games', rank: null, z: null, stats: [] })
  })

  it('leaves a player the viewer unticked out of every number, and keeps him on the poster', () => {
    const overrides = { [overrideKey(TRADE.id, 21)]: false }
    const left = buildTradeReport({ ...INPUT, overrides })!
    const [, b] = left.sides
    expect(left.leftOut).toBe(1)
    expect(b.gp).toBe(3)
    expect(b.avgZ).toBeCloseTo(-0.03, 6)
    expect(b.players[1]).toMatchObject({ name: 'Evan Mobley', counted: false })
    expect(b.players[1].pills.map(p => p.label)).toContain('Not counted')
    expect(b.categories.find(c => c.label === 'PTS')?.value).toBe('9.3')
    expect(left.span).toBe('52 days on · through Dec 31')
    expect(tradeReportContentKey(left)).not.toBe(tradeReportContentKey(report()))
  })

  it('shows the open-spot pickup only for a viewer who counted it', () => {
    const pickup = { ...TRADE.sides[1].received[2], player_id: 31, name: 'Spot Pickup' }
    const trade = { ...TRADE, open_roster_spot: { team_id: 1, added_on: '2026-11-10', stint: pickup } }
    expect(buildTradeReport({ ...INPUT, trade })!.sides[0].players).toHaveLength(3)
    const counted = buildTradeReport({ ...INPUT, trade, overrides: { [overrideKey(trade.id, 'open_spot')]: true } })!
    expect(counted.sides[0].players).toHaveLength(4)
    expect(counted.sides[0].players.find(p => p.name === 'Spot Pickup')?.pills.map(p => p.label)).toContain('Open spot pickup')
    expect(counted.sides[0].gp).toBe(10)
  })

  it('says which side is ahead in each category and gives each its category z', () => {
    const { rows } = report()
    expect(rows.slice(1).map(row => row.lead)).toEqual([0, 0, 0, 1, 0, 0, 1, 0])
    // The fixture gives a player the same z in every category: the side's is his games-weighted mean.
    expect(rows[8].z[0]).toBeCloseTo((-0.17 * 1 + 1 * 2 + 0.53 * 4) / 7, 6)
    expect(rows[8].z[1]).toBeCloseTo((-0.16 * 12 + -0.03 * 3) / 15, 6)
    const left = buildTradeReport({ ...INPUT, overrides: { [overrideKey(TRADE.id, 21)]: false } })!
    expect(left.rows[8].z[1]).toBeCloseTo(-0.03, 6)
  })

  it('splits a bar in half when neither side has a number', () => {
    const idle = { ...TRADE, sides: TRADE.sides.map(side => ({ ...side, received: [TRADE.sides[1].received[1]] })) }
    const none = buildTradeReport({ ...INPUT, trade: idle })!
    expect(none.rows.every(row => row.share === 0.5)).toBe(true)
    expect(none.rows[8]).toMatchObject({ values: ['—', '—'], lead: null, z: [null, null] })
  })

  it('gives a category where less is better to the side with less', () => {
    const withTo = (to: number, side: 0 | 1) => ({ ...TRADE.sides[side], received: TRADE.sides[side].received.map(s => ({ ...s, totals: { ...s.totals, TO: s.games_played * to } })) })
    const trade = { ...TRADE, sides: [withTo(3, 0), withTo(1, 1)] }
    const turnovers = buildTradeReport({ ...INPUT, trade, categories: ['PTS', 'TO'] })!
    expect(turnovers.sides.map(side => side.categories[1])).toEqual([
      { label: 'TO', value: '3.0', win: false },
      { label: 'TO', value: '1.0', win: true },
    ])
  })

  it('counts one game in the singular', () => {
    expect(report().sides[0].players[2].meta).toBe('Nov 9 – Nov 10 · 1 of 1 game')
  })

  it('makes no poster for a trade that is not between two teams', () => {
    expect(buildTradeReport({ ...INPUT, trade: { ...TRADE, sides: [TRADE.sides[0]] } })).toBeNull()
  })
})

describe('trade report text', () => {
  it('signs numbers with a true minus and never a signed zero', () => {
    expect([signedFixed(1.234, 2), signedFixed(-0.5, 1), signedFixed(-0.004, 2), signedFixed(0, 0)]).toEqual(['+1.23', '−0.5', '0.00', '0'])
  })

  it('writes the caption that rides with the image', () => {
    expect(tradeReportMessage(report(), 'https://x.test/t')).toBe([
      'Trade report · Nov 9, 2026',
      'NUM1 got Davion Mitchell, Julius Randle, Alex Sarr',
      'HHT got Jamal Shead, Evan Mobley, Isaiah Jackson',
      'https://x.test/t',
    ].join('\n'))
  })
})
