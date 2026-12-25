// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { usePagedList } from '../usePagedList'

const items = Array.from({ length: 23 }, (_, i) => i + 1)

describe('usePagedList', () => {
  it('gives one page and its place in the list', () => {
    const { result } = renderHook(() => usePagedList(items, 10, 'a'))
    act(() => result.current.setPage(3))
    expect(result.current).toMatchObject({ safePage: 3, totalPages: 3, slice: [21, 22, 23], from: 21, to: 23 })
  })
  it('goes back to page 1 when the listing changes', () => {
    const { result, rerender } = renderHook(({ k }) => usePagedList(items, 10, k), { initialProps: { k: 'a' } })
    act(() => result.current.setPage(2))
    rerender({ k: 'b' })
    expect(result.current.safePage).toBe(1)
  })
  it('stays on a page that exists when the list shrinks, and counts nothing from 0', () => {
    const { result, rerender } = renderHook(({ list }) => usePagedList(list, 10, 'a'), { initialProps: { list: items } })
    act(() => result.current.setPage(3))
    rerender({ list: items.slice(0, 5) })
    expect(result.current).toMatchObject({ safePage: 1, from: 1, to: 5 })
    rerender({ list: [] })
    expect(result.current).toMatchObject({ totalPages: 1, from: 0, to: 0 })
  })
})
