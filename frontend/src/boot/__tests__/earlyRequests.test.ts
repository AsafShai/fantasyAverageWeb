// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchEarly, requestsFor, startEarlyRequests } from '../earlyRequests'

const API = 'http://localhost:8000/api'

describe('requestsFor', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-05T12:00:00-05:00') }) })
  afterEach(() => { vi.useRealTimers() })

  it('asks for last night on the Team page until 09:00 in New York', () => {
    vi.setSystemTime(new Date('2026-11-05T08:59:00-05:00'))
    expect(requestsFor('/team/7', '')).toContain('/teams/7/roster-day?date=2026-11-04')
    vi.setSystemTime(new Date('2026-11-05T09:00:00-05:00'))
    expect(requestsFor('/team/7', '')).toContain('/teams/7/roster-day')
  })

  it('starts what the page shows first, then the team list of the header', () => {
    expect(requestsFor('/', '')).toEqual(['/league/summary', '/rankings?order=asc', '/league/today', '/teams/'])
    expect(requestsFor('/team/7/', '')).toEqual(['/teams/7?time_period=season', '/league/summary', '/teams/7/roster-day', '/teams/'])
  })

  it('leaves out requests the address changes', () => {
    expect(requestsFor('/players', '?period=last_7')).toEqual(['/teams/'])
    expect(requestsFor('/team/7', '?mode=stats')).toEqual(['/teams/7?time_period=season', '/league/summary', '/teams/'])
    expect(requestsFor('/rankings', '?from=2026-11-01&to=2026-11-05')).toEqual(['/league/summary', '/teams/'])
  })

  it('knows nothing about other pages', () => {
    expect(requestsFor('/trade', '')).toEqual(['/teams/'])
    expect(requestsFor('/player/abc', '')).toEqual(['/teams/'])
  })
})

describe('fetchEarly', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    delete window.__early
  })

  const start = (fetch: ReturnType<typeof vi.fn>) => {
    vi.stubGlobal('fetch', fetch)
    startEarlyRequests({ pathname: '/trade', search: '' } as Location)
  }

  it('hands an early answer over once, then asks again', async () => {
    const fetch = vi.fn(async () => new Response('early'))
    start(fetch)
    expect(await (await fetchEarly(new Request(`${API}/teams/`))).text()).toBe('early')
    expect(fetch).toHaveBeenCalledTimes(1)
    await fetchEarly(new Request(`${API}/teams/`))
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('asks again when the early request failed', async () => {
    start(vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new Response('second')))
    expect(await (await fetchEarly(new Request(`${API}/teams/`))).text()).toBe('second')
  })

  it('does not use an old answer', async () => {
    vi.useFakeTimers()
    start(vi.fn().mockResolvedValueOnce(new Response('old')).mockResolvedValue(new Response('new')))
    vi.advanceTimersByTime(31_000)
    expect(await (await fetchEarly(new Request(`${API}/teams/`))).text()).toBe('new')
  })
})
