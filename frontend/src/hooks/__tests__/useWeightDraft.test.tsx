import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useWeightDraft } from '../useWeightDraft'

const weights = { 'FG%': 1, 'FT%': 1, '3PM': 1, REB: 1, AST: 1, STL: 1, BLK: 1, PTS: 1.5 }

describe('useWeightDraft', () => {
  it('turns a punt off even when the category was already 0 when the sliders mounted', () => {
    const onCommit = vi.fn()
    const { result } = renderHook(() => useWeightDraft({ ...weights, 'FT%': 0 }, onCommit))

    expect(result.current.isPunted('FT%')).toBe(true)
    act(() => result.current.togglePunt('FT%'))

    expect(result.current.isPunted('FT%')).toBe(false)
    expect(result.current.weights['FT%']).toBe(1)
    expect(onCommit).toHaveBeenCalledWith(expect.objectContaining({ 'FT%': 1 }))
  })

  it('restores the weight from before the punt', () => {
    const onCommit = vi.fn()
    const { result } = renderHook(() => useWeightDraft(weights, onCommit))

    act(() => result.current.togglePunt('PTS'))
    expect(result.current.weights.PTS).toBe(0)
    act(() => result.current.togglePunt('PTS'))
    expect(result.current.weights.PTS).toBe(1.5)
  })

  it('restores the last slider value when the slider itself reaches 0', () => {
    vi.useFakeTimers()
    const onCommit = vi.fn()
    const { result } = renderHook(() => useWeightDraft(weights, onCommit))

    act(() => result.current.slide('REB', 0.4))
    act(() => result.current.slide('REB', 0))
    act(() => result.current.togglePunt('REB'))

    expect(result.current.weights.REB).toBe(0.4)
    vi.useRealTimers()
  })
})
