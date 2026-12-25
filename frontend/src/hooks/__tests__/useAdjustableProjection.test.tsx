import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PlayerMatchup } from '../../types/api'
import { useAdjustableProjection, whoIsOut } from '../useAdjustableProjection'

const predict = vi.hoisted(() => vi.fn((...args: unknown[]) => ({ args, unwrap: () => new Promise(() => {}) })))
vi.mock('../../store/api/fantasyApi', () => ({
  usePredictProjectionMutation: () => [predict],
}))

function matchup(defaultMinutes: number, over: Partial<PlayerMatchup> = {}): PlayerMatchup {
  return {
    player_name: 'Podziemski', pro_team: 'GSW', opponent: 'DEN', is_home: true, game_date: '2026-12-25',
    projection: { default_minutes: defaultMinutes, status: 'green', reason: '', stats: null },
    ...over,
  } as PlayerMatchup
}

const setup = () => renderHook(({ m }) => useAdjustableProjection(m), { initialProps: { m: matchup(33) } })

describe('useAdjustableProjection', () => {
  it('follows the default while the minutes were not set by hand', () => {
    const { result, rerender } = setup()
    rerender({ m: matchup(35) })   // a teammate was switched to out
    expect(result.current.minutes).toBe(35)
    expect(result.current.isAdjusted).toBe(false)
  })

  it('re-predicts with the teammates his slate line has as out', () => {
    vi.useFakeTimers()
    const m = matchup(33)
    m.projection!.out_teammates = ['Stephen Curry']
    const { result } = renderHook(() => useAdjustableProjection(m))
    act(() => result.current.setMinutes(20))
    act(() => { vi.advanceTimersByTime(400) })
    expect(predict).toHaveBeenLastCalledWith(expect.objectContaining({ minutes: 20, team: 'GSW', out_teammates: ['Stephen Curry'] }))
    vi.useRealTimers()
  })

  it('says who is out as the slate line was told, or nothing when it was not', () => {
    expect(whoIsOut('GSW', { out_teammates: ['Stephen Curry'], out_unseen: ['New Arrival'] }))
      .toEqual({ team: 'GSW', out_teammates: ['Stephen Curry', 'New Arrival'] })
    expect(whoIsOut('GSW', { out_teammates: [] })).toEqual({ team: 'GSW', out_teammates: [] })
    expect(whoIsOut('GSW', { out_known: false, out_teammates: [] })).toEqual({})
    expect(whoIsOut('GSW', null)).toEqual({})
  })

  it('shows the new line when who is out changes and the default minutes do not', () => {
    const line = (pts: number, out: string[]) => {
      const m = matchup(33)
      m.projection!.stats = { pts } as NonNullable<PlayerMatchup['projection']>['stats']
      m.projection!.out_teammates = out
      return m
    }
    const { result, rerender } = renderHook(({ m }) => useAdjustableProjection(m), { initialProps: { m: line(18, []) } })
    rerender({ m: line(21, ['Stephen Curry']) })
    expect(result.current.stats?.pts).toBe(21)
  })

  it('asks again with the kept minutes when who is out changes under hand-set minutes', () => {
    vi.useFakeTimers()
    predict.mockClear()
    const out = (names: string[]) => {
      const m = matchup(33)
      m.projection!.out_teammates = names
      return m
    }
    const { result, rerender } = renderHook(({ m }) => useAdjustableProjection(m), { initialProps: { m: out([]) } })
    act(() => result.current.setMinutes(36))
    // The star goes out while the first re-predict still waits: it must send the new list.
    rerender({ m: out(['Stephen Curry']) })
    act(() => { vi.advanceTimersByTime(400) })
    expect(predict).toHaveBeenCalledTimes(1)
    expect(predict).toHaveBeenLastCalledWith(expect.objectContaining({ minutes: 36, out_teammates: ['Stephen Curry'] }))
    // And once it has landed, a later change asks again.
    rerender({ m: out([]) })
    act(() => { vi.advanceTimersByTime(400) })
    expect(predict).toHaveBeenCalledTimes(2)
    expect(predict).toHaveBeenLastCalledWith(expect.objectContaining({ minutes: 36, out_teammates: [] }))
    expect(result.current.minutes).toBe(36)
    vi.useRealTimers()
  })

  it('keeps minutes set by hand when only the default moves under them', () => {
    const { result, rerender } = setup()
    act(() => result.current.setMinutes(20))
    rerender({ m: matchup(35) })
    expect(result.current.minutes).toBe(20)
    expect(result.current.isAdjusted).toBe(true)
  })

  it('setting the minutes back to the default is not a hand-set number', () => {
    const { result, rerender } = setup()
    act(() => result.current.setMinutes(20))
    act(() => result.current.setMinutes(33))
    rerender({ m: matchup(35) })
    expect(result.current.minutes).toBe(35)
  })

  it('drops hand-set minutes on another game, also a second straight one against the same opponent', () => {
    const { result, rerender } = setup()
    act(() => result.current.setMinutes(20))
    rerender({ m: matchup(34, { game_date: '2026-12-27', is_home: false }) })
    expect(result.current.minutes).toBe(34)
    expect(result.current.isAdjusted).toBe(false)
  })
})
