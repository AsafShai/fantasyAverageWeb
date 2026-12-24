// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const UA = {
  chrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0',
  safari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
}

describe('crash reports', () => {
  let report: typeof import('../crashReport')
  const fetch = vi.fn()
  const bodies = () => fetch.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string))

  beforeEach(async () => {
    vi.resetModules()
    fetch.mockReset().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)
    window.history.replaceState(null, '', '/players?q=someone')
    report = await import('../crashReport')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    window.history.replaceState(null, '', '/')
  })

  it('sends message, path, version and browser, and nothing else', () => {
    report.reportCrash('TypeError: x is undefined')
    expect(fetch.mock.calls[0][0]).toBe('http://localhost:8000/api/client-errors')
    expect(Object.keys(bodies()[0]).sort()).toEqual(['browser', 'message', 'path', 'version'])
    expect(bodies()[0]).toMatchObject({ message: 'TypeError: x is undefined', path: '/players' })
  })

  it('removes e-mail addresses and queries, and cuts long messages', () => {
    report.reportCrash('Failed for a.b@example.com at https://x.test/api/teams?name=secret')
    expect(bodies()[0].message).toBe('Failed for [email] at https://x.test/api/teams')
    report.reportCrash('y'.repeat(1000))
    expect(bodies()[1].message).toHaveLength(300)
  })

  it('ignores extensions, errors without detail and harmless notices', () => {
    report.reportCrash('TypeError: boom', 'at f (chrome-extension://abc/content.js:1:1)')
    report.reportCrash('TypeError: boom', 'safari-web-extension://abc/x.js')
    report.reportCrash('Script error.')
    report.reportCrash('ResizeObserver loop completed with undelivered notifications.')
    report.reportCrash('AbortError: The user aborted a request.')
    report.reportCrash('')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends the same message once, and at most five', () => {
    report.reportCrash('same')
    report.reportCrash('same')
    for (let i = 0; i < 10; i++) report.reportCrash(`error ${i}`)
    expect(fetch).toHaveBeenCalledTimes(5)
  })

  it('never throws', () => {
    fetch.mockImplementation(() => { throw new Error('blocked') })
    expect(() => report.reportCrash('boom')).not.toThrow()
  })

  it('names the browser without its full signature', () => {
    expect(report.shortBrowser(UA.chrome)).toBe('Chrome 140 Android')
    expect(report.shortBrowser(UA.edge)).toBe('Edge 140 Windows')
    expect(report.shortBrowser(UA.safari)).toBe('Safari 18 iPhone')
    expect(report.shortBrowser('curl/8')).toBe('Other')
  })
})
