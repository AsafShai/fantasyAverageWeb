import { expect, it } from 'vitest'
import type { HeatmapData } from '../../types/api'
import { orderHeatmap } from '../heatmapOrder'

const heat = {
  teams: [{ team_id: 1, team_name: 'bears' }, { team_id: 2, team_name: 'Ants' }],
  categories: ['PTS', 'FG%'],
  data: [[100, 0.4], [120, 0.5]], normalized_data: [[0, 0.1], [1, 0.9]], ranks_data: [[1, 1], [2, 2]],
} as HeatmapData

it('puts the columns in the app order, cells with them', () => {
  const h = orderHeatmap(heat, null, 'asc')
  expect(h.categories).toEqual(['FG%', 'PTS'])
  expect(h.data[0]).toEqual([0.4, 100])
  expect(h.teams.map(t => t.team_id)).toEqual([1, 2])
})

it('sorts by name or by a category, every part of the row together', () => {
  expect(orderHeatmap(heat, 'team', 'asc').teams.map(t => t.team_name)).toEqual(['Ants', 'bears'])
  const h = orderHeatmap(heat, 'PTS', 'desc')
  expect(h.teams[0].team_id).toBe(2)
  expect(h.ranks_data[0]).toEqual([2, 2])
})
