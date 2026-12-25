import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useFollowedWeights, useGlobalWeights, usePageWeights } from '../useCategoryWeights'

const GLOBAL = 'fw:playerRankings.weights'
const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null')
/** The site's weights, a page that follows them, and the two pages with sliders, as open at once. */
const site = () => renderHook(() => ({
  global: useGlobalWeights(),
  followed: useFollowedWeights(),
  rankings: usePageWeights('rankings'),
  trade: usePageWeights('trade'),
}))

describe('category weights of the site and of a page', () => {
  beforeEach(() => localStorage.clear())

  it('starts even: nothing to follow and no page on its own', () => {
    const { result } = site()
    expect(result.current.followed).toBeUndefined()
    expect(result.current.rankings.own).toBe(false)
  })

  it('reaches every page when Settings changes', () => {
    const { result } = site()
    act(() => result.current.global[1]({ ...result.current.global[0], AST: 1.3 }))
    expect(result.current.followed).toMatchObject({ AST: 1.3 })
    expect(result.current.rankings.weights.AST).toBe(1.3)
    expect(result.current.trade.weights.AST).toBe(1.3)
    expect(result.current.rankings.own).toBe(false)
  })

  it('keeps weights someone already saved on Player Rankings', () => {
    localStorage.setItem(GLOBAL, JSON.stringify({ AST: 2, PTS: 1 }))
    const { result } = site()
    expect(result.current.followed).toEqual({ AST: 2, PTS: 1 })
    expect(result.current.rankings.own).toBe(false)
  })

  it('keeps a page change on that page', () => {
    const { result } = site()
    act(() => result.current.rankings.setWeights({ ...result.current.rankings.weights, 'FT%': 0 }))
    expect(result.current.rankings).toMatchObject({ own: true, weights: { 'FT%': 0 } })
    expect(result.current.trade.own).toBe(false)
    expect(result.current.followed).toBeUndefined()
    expect(stored(GLOBAL)['FT%']).toBe(1)

    act(() => result.current.rankings.backToGlobal())
    expect(result.current.rankings.own).toBe(false)
    expect(stored('fw:playerRankings.pageWeights')).toBeNull()
  })

  it('follows again once the page is moved back to the global weights by hand', () => {
    const { result } = site()
    act(() => result.current.trade.setWeights({ ...result.current.trade.weights, PTS: 0 }))
    act(() => result.current.trade.setWeights({ ...result.current.trade.weights, PTS: 1 }))
    expect(result.current.trade.own).toBe(false)
  })

  it('saves a page to global on request, and takes it back', () => {
    const { result } = site()
    act(() => result.current.global[1]({ ...result.current.global[0], REB: 1.5 }))
    act(() => result.current.trade.setWeights({ ...result.current.trade.weights, 'FT%': 0 }))
    act(() => result.current.trade.saveToGlobal())
    expect(result.current.followed).toMatchObject({ REB: 1.5, 'FT%': 0 })
    expect(result.current.rankings.weights['FT%']).toBe(0)
    expect(result.current.trade.own).toBe(false)

    act(() => result.current.trade.undoSave?.())
    expect(result.current.followed).toMatchObject({ REB: 1.5, 'FT%': 1 })
    expect(result.current.trade).toMatchObject({ own: true, undoSave: null, weights: { 'FT%': 0 } })
  })

  it("carries the merged Trade Analyzer's old weights over once, for that page only", () => {
    localStorage.setItem('fw:tradeMerge.weights', JSON.stringify({ BLK: 0, PTS: 1 }))
    const first = site()
    expect(first.result.current.trade).toMatchObject({ own: true, weights: { BLK: 0 } })
    expect(first.result.current.followed).toBeUndefined()
    act(() => first.result.current.trade.backToGlobal())
    first.unmount()
    expect(site().result.current.trade.own).toBe(false)
  })
})
