import { describe, expect, it } from 'vitest'
import type { ProjectionStats } from '../../types/api'
import { nextGameTitle, projectionLine } from '../nextGameFormat'

const stats = { pts: 22.6, reb: 4.6, ast: 5.2, three_pm: 2.8, stl: 1.1, blk: 0.4, fgm: 8.1, fga: 16.9, fg_pct: 0.479, ftm: 3.6, fta: 4.3, ft_pct: 0.837 } as ProjectionStats

describe('projectionLine', () => {
  it('shows one decimal as projected', () => {
    const line = projectionLine(stats, false)
    expect([line.fgm, line.fga, line.value('pts'), line.value('reb')]).toEqual(['8.1', '16.9', '22.6', '4.6'])
    expect(line.fg.pct).toBe('47.9%')
  })
  it('adds up in whole numbers: points come from the makes shown', () => {
    const line = projectionLine(stats, true)
    expect(Number(line.value('pts'))).toBe(2 * Number(line.fgm) + Number(line.value('three_pm')) + Number(line.ftm))
    expect(line.fg.frac).toBe(`${line.fgm}/${line.fga}`)
  })
})

describe('nextGameTitle', () => {
  it('names the game, or says it is the last one played', () => {
    const game = { is_home: false, opponent: 'BOS', game_date: null, scheduled: true }
    expect(nextGameTitle(game)).toEqual({ vs: '@ BOS', when: 'Next game: @ BOS' })
    expect(nextGameTitle({ ...game, scheduled: false }).when).toMatch(/^Next game unavailable — showing @ BOS/)
  })
})
