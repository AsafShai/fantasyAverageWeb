// @vitest-environment jsdom
// @ts-expect-error recharts ships no types for its internals
import { getStringSize } from 'recharts/es6/util/DOMUtils'
import { afterEach, describe, expect, it } from 'vitest'
import { addChartMeasureBox } from '../chartMeasureBox'

const boxes = () => document.querySelectorAll('#recharts_measurement_span')

describe('addChartMeasureBox', () => {
  afterEach(() => boxes().forEach(box => box.remove()))

  it('is the box recharts measures in, and keeps one text node', () => {
    addChartMeasureBox()
    const box = boxes()[0]
    const node = box.firstChild
    getStringSize('Oct 21', { fontSize: 12 })
    expect(box).toHaveProperty('innerHTML', 'Oct 21')
    getStringSize('Nov 3', { fontSize: 12 })
    expect(box).toHaveProperty('innerHTML', 'Nov 3')
    expect(box.firstChild).toBe(node)
    expect(boxes()).toHaveLength(1)
  })

  it('adds only one box', () => {
    addChartMeasureBox()
    addChartMeasureBox()
    expect(boxes()).toHaveLength(1)
  })
})
