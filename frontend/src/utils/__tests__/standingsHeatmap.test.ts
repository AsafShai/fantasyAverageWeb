import { describe, expect, it } from 'vitest'
import type { RankingStats } from '../../types/api'
import { heatCellStyle, luminance } from '../colorUtils'
import { heatNote } from '../rankingsTable'
import { standingsHeat } from '../standingsHeatmap'

const row = (id: number, stats: Record<string, number>, points: Record<string, number>, gp = 10) =>
  ({ team: { team_id: id, team_name: `Team ${id}` }, gp, stats, category_ranks: points }) as unknown as RankingStats

describe('standingsHeat', () => {
  it('puts the lowest at 0, the league average at 0.5 and the highest at 1', () => {
    const heat = standingsHeat([row(1, { PTS: 10 }, { PTS: 1 }, 40), row(2, { PTS: 20 }, { PTS: 2 }, 50), row(3, { PTS: 60 }, { PTS: 3 }, 60)], ['PTS'])
    expect(heat.get(1)!.PTS).toBe(0)
    expect(heat.get(2)!.PTS).toBeCloseTo(0.25) // average 30: halfway from the lowest to it
    expect(heat.get(3)!.PTS).toBe(1)
    expect([1, 2, 3].map(id => heat.get(id)!.gp)).toEqual([0, 0.5, 1])
  })

  it('turns a fewer-is-better category around, so green is always the better end', () => {
    const heat = standingsHeat([row(1, { TO: 10 }, { TO: 3 }), row(2, { TO: 14 }, { TO: 2 }), row(3, { TO: 18 }, { TO: 1 })], ['TO'])
    expect([1, 2, 3].map(id => heat.get(id)!.TO)).toEqual([1, 0.5, 0])
  })

  it('is neutral when all teams are level or one has no value', () => {
    const heat = standingsHeat([row(1, { BLK: 5, STL: 1 }, { BLK: 1.5, STL: 1 }), row(2, { BLK: 5 }, { BLK: 1.5 }), row(3, { BLK: 5, STL: 3 }, { BLK: 1.5, STL: 2 })], ['BLK', 'STL'])
    expect([1, 2, 3].map(id => heat.get(id)!.BLK)).toEqual([0.5, 0.5, 0.5])
    expect([1, 2, 3].map(id => heat.get(id)!.STL)).toEqual([0, 0.5, 1])
  })
})

describe('heatCellStyle', () => {
  const hex = (rgb: string) => `#${rgb.match(/\d+/g)!.map(v => Number(v).toString(16).padStart(2, '0')).join('')}`

  it('keeps small text readable on every step of the scale, light and dark', () => {
    for (const dark of [false, true]) {
      for (let step = 0; step <= 100; step += 1) {
        const { backgroundColor, color } = heatCellStyle(step / 100, dark)
        const l = luminance(hex(backgroundColor))
        const contrast = color === 'white' ? 1.05 / (l + 0.05) : (l + 0.05) / 0.05
        expect(contrast, `${step} ${dark ? 'dark' : 'light'}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})

describe('heatNote', () => {
  const alpha = row(1, { PTS: 4000 }, { PTS: 11 })
  const move = { team_id: 1, team_name: 'Team 1', rank_delta: 0, total_delta: 0, gp_delta: 3, categories: { PTS: -1.5 }, stat_deltas: { PTS: 118 } }

  it('says the roto points, the stat added in Totals and the places moved', () => {
    expect(heatNote(alpha, 'PTS', move, true)).toBe('(11) +118 ▼1.5')
    expect(heatNote(alpha, 'PTS', move, false)).toBe('(11) ▼1.5')
  })

  it('says only the points when nothing moved or the movers are hidden', () => {
    expect(heatNote(alpha, 'PTS', { ...move, categories: { PTS: 0 }, stat_deltas: { PTS: 0 } }, true)).toBe('(11)')
    expect(heatNote(alpha, 'PTS', undefined, true)).toBe('(11)')
  })
})
