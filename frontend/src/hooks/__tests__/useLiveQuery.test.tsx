import { act, renderHook } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { createApi } from '@reduxjs/toolkit/query/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLiveQuery } from '../useLiveQuery'
import type { LiveBlock } from '../../utils/live'

const live: LiveBlock = { slate_date: null, active: true, period: 24, as_of: null, games_total: 4, games_live: 2, games_final: 0, official_updated_at: null }
const waiting: LiveBlock = { ...live, active: false, games_live: 0 }
const betweenGames: LiveBlock = { ...live, games_live: 0, games_final: 2 }
const allFinal: LiveBlock = { ...live, games_live: 0, games_final: 4 }
const noGames: LiveBlock = { ...waiting, games_total: 0 }

const MINUTE = 60_000

/** A real RTK Query store, so the tests count the requests that go out. */
function setup() {
  const server: { live?: LiveBlock; down?: boolean } = {}
  const request = vi.fn<(day: string) => void>()
  const api = createApi({
    baseQuery: (day: string) => {
      request(day)
      if (server.down) return { error: 'offline' }
      // Only today carries a live block, as in the roster-day response.
      return { data: day === 'today' && server.live ? { live: server.live } : {} }
    },
    endpoints: build => ({ day: build.query<{ live?: LiveBlock }, string>({ query: day => day }) }),
  })
  const store = configureStore({ reducer: { api: api.reducer }, middleware: get => get().concat(api.middleware) })
  const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>
  const open = (day: string, options: object = {}) =>
    renderHook((p: { day: string; options: object }) => useLiveQuery(api.useDayQuery, p.day, p.options), {
      wrapper, initialProps: { day, options },
    })
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
  const leaveTab = () => act(() => { store.dispatch(api.internalActions.onFocusLost()) })
  const returnToTab = () => act(async () => { store.dispatch(api.internalActions.onFocus()); await vi.advanceTimersByTimeAsync(10) })
  return { server, request, open, pass, leaveTab, returnToTab }
}

describe('useLiveQuery', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('checks every 5 min before the first tip-off, then every 60 s until all games are final', async () => {
    const { server, request, open, pass } = setup()
    server.live = waiting
    open('today')
    await pass(100)
    expect(request).toHaveBeenCalledTimes(1)
    await pass(4 * MINUTE)
    expect(request).toHaveBeenCalledTimes(1)

    server.live = live
    await pass(MINUTE)
    expect(request).toHaveBeenCalledTimes(2)

    server.live = betweenGames
    await pass(MINUTE)
    expect(request).toHaveBeenCalledTimes(3)
    server.live = live
    await pass(MINUTE)
    expect(request).toHaveBeenCalledTimes(4)

    server.live = allFinal
    await pass(MINUTE)
    expect(request).toHaveBeenCalledTimes(5)
    await pass(60 * MINUTE)
    expect(request).toHaveBeenCalledTimes(5)
  })

  it.each([['no games', noGames], ['no live block', undefined]])('does not poll with %s', async (_name, block) => {
    const { server, request, open, pass } = setup()
    server.live = block
    open('today')
    await pass(60 * MINUTE)
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('stops polling when the page moves from today to a past night', async () => {
    const { server, request, open, pass } = setup()
    server.live = live
    const { rerender } = open('today')
    await pass(MINUTE + 100)
    expect(request).toHaveBeenCalledTimes(2)
    rerender({ day: '2026-11-01', options: {} })
    await pass(60 * MINUTE)
    expect(request).toHaveBeenCalledTimes(3)
    expect(request).toHaveBeenLastCalledWith('2026-11-01')
  })

  it('does not poll a past night whose request fails', async () => {
    // RTK Query keeps today's response as `data` then; only currentData is empty.
    const useQuery = vi.fn<(arg: string, options: object) => { data?: { live?: LiveBlock }; currentData?: { live?: LiveBlock } }>(
      () => ({ data: { live }, currentData: undefined }))
    renderHook(() => useLiveQuery(useQuery, '2026-11-01'))
    expect(useQuery.mock.calls.at(-1)![1]).toMatchObject({ pollingInterval: 0 })
  })

  it('does not poll in a hidden tab, and asks again at once on coming back', async () => {
    const { server, request, open, pass, leaveTab, returnToTab } = setup()
    server.live = live
    open('today', { refetchOnFocus: true })
    await pass(100)
    leaveTab()
    await pass(60 * MINUTE)
    expect(request).toHaveBeenCalledTimes(1)
    await returnToTab()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('coming back to a page asks again at once when the kept answer is old', async () => {
    const { server, request, open, pass } = setup()
    server.live = live
    const first = open('today')
    await pass(100)
    first.unmount()
    // Away for 20 s: the kept answer is good, and the timer goes on from here.
    await pass(20_000)
    const second = open('today')
    await pass(100)
    expect(request).toHaveBeenCalledTimes(1)
    second.unmount()
    await pass(20_000)
    const third = open('today')
    expect(third.result.current).toMatchObject({ currentData: { live } })
    await pass(100)
    expect(request).toHaveBeenCalledTimes(2)
    await pass(MINUTE)
    expect(request).toHaveBeenCalledTimes(3)
  })

  it.each([['a past night', '2026-11-01', live], ['a night that is over', 'today', allFinal]])('coming back to %s asks nothing', async (_name, day, block) => {
    const { server, request, open, pass } = setup()
    server.live = block
    const first = open(day)
    await pass(100)
    first.unmount()
    await pass(50_000)
    open(day)
    await pass(100)
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('makes no request for a skipped query, on coming back either', async () => {
    const { server, request, open, pass, returnToTab } = setup()
    server.live = live
    open('today', { skip: true, refetchOnFocus: true })
    await pass(10 * MINUTE)
    await returnToTab()
    expect(request).not.toHaveBeenCalled()
  })

  it('keeps showing the last response when a check fails, and keeps checking', async () => {
    const { server, request, open, pass } = setup()
    server.live = live
    const { result } = open('today')
    await pass(100)
    server.down = true
    await pass(MINUTE)
    expect(request).toHaveBeenCalledTimes(2)
    expect(result.current).toMatchObject({ data: { live }, error: undefined, isError: false })
    await pass(MINUTE)
    expect(request).toHaveBeenCalledTimes(3)
  })

  it('reports the error when there is nothing to show', async () => {
    const { server, open, pass } = setup()
    server.down = true
    const { result } = open('today')
    await pass(100)
    expect(result.current).toMatchObject({ error: 'offline', isError: true })
  })
})
