import { describe, expect, it } from 'vitest'
import type { Player, RosterDayStats } from '../../types/api'
import { boardSort, lineupRows, nextSort, nightCells, playerPeriodCells, puntedStats, sortBoard, STAT_KEYS, weightedZ, zText, zTone } from '../teamBoard'

const line = { minutes: 31, fgm: 6, fga: 15, ftm: 0, fta: 0, three_pm: 1, reb: 7, ast: 3, stl: 1, blk: 1, pts: 13, to: 2 } as RosterDayStats

describe('teamBoard', () => {
  it('puts Z, minutes and usage before the categories', () => {
    expect(STAT_KEYS.slice(0, 5)).toEqual(['z', 'minutes', 'usg_pct', 'fg_percentage', 'ft_percentage'])
    expect(STAT_KEYS.at(-1)).toBe('pts')
  })

  it('writes a night as made/attempted with the percentage under it', () => {
    const cells = nightCells(line)
    expect(cells.fg_percentage).toEqual({ text: '6/15', sub: '40.0%' })
    expect(cells.ft_percentage?.text).toBe('0/0')
    expect(cells.ft_percentage?.sub).toBeUndefined()
    expect(cells.pts?.text).toBe('13')
  })

  it('writes a period as the percentage with the shots under it, per game or in total', () => {
    const player = { stats: { gp: 2, minutes: 60, fgm: 9, fga: 20, ftm: 4, fta: 4, fg_percentage: 0.45, ft_percentage: 1, three_pm: 3, reb: 10, ast: 4, stl: 1, blk: 0, pts: 25 } } as unknown as Player
    expect(playerPeriodCells(player, true).fg_percentage).toEqual({ text: '45.0', sub: '4.5/10.0' })
    expect(playerPeriodCells(player, true).ft_percentage?.text).toBe('100')
    expect(playerPeriodCells(player, true).pts?.text).toBe('12.5')
    expect(playerPeriodCells(player, false).pts?.text).toBe('25')
    expect(playerPeriodCells(player, false).fg_percentage?.sub).toBe('9/20')
  })

  it('never writes a minus before zero', () => {
    expect([0.7, -1.163, -0.001, 0].map(zText)).toEqual(['+0.70', '−1.16', '0.00', '0.00'])
    expect([0.5, 0.1, -0.5].map(zTone)).toEqual(['up', 'flat', 'down'])
  })

  it('weighs a team Z by games played', () => {
    expect(weightedZ([{ z: 1, gp: 3 }, { z: -1, gp: 1 }, { z: null, gp: 9 }])).toBeCloseTo(0.5)
    expect(weightedZ([])).toBeNull()
  })

  it('shows the empty slots of the lineup, starters first', () => {
    const rows = lineupRows([{ id: 1, lineup_slot: 'BE' }, { id: 2, lineup_slot: 'PG' }, { id: 3, lineup_slot: 'IR' }], p => String(p.id))
    expect(rows[0]).toMatchObject({ slot: 'PG', bench: false, player: { id: 2 } })
    expect(rows.filter(row => !row.player).map(row => row.slot)).toEqual(['SG', 'SF', 'PF', 'C', 'G', 'F', 'UTIL', 'UTIL', 'UTIL'])
    expect(rows.slice(-2).map(row => [row.slot, row.bench])).toEqual([['BE', true], ['IR', true]])
  })

  it('sorts best first, ranks from #1, and keeps players without a number last', () => {
    expect(nextSort(null, 'pts')).toEqual({ key: 'pts', dir: 'desc' })
    expect(nextSort({ key: 'pts', dir: 'desc' }, 'pts')).toEqual({ key: 'pts', dir: 'asc' })
    expect(nextSort(null, 'rank')).toEqual({ key: 'rank', dir: 'asc' })
    expect(boardSort('night', 'lineup_slot', 'asc')).toBeNull()
    expect(boardSort('ahead', 'games', 'desc')).toBeNull()
    expect(sortBoard([3, null, 9], n => n, 'desc')).toEqual([9, 3, null])
    expect(sortBoard([3, null, 9], n => n, 'asc')).toEqual([3, 9, null])
  })
})

describe('puntedStats', () => {
  it('is the columns of the categories with weight 0, not of the ones that only changed', () => {
    expect([...puntedStats({ 'FT%': 0, BLK: 0, AST: 1.3, STL: 0.1 })]).toEqual(['ft_percentage', 'blk'])
    expect(puntedStats(undefined).size).toBe(0)
  })
})
