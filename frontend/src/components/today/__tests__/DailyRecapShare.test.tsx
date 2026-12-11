import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toBlob } from 'html-to-image'
import type { RecapNight } from '../../../types/api'
import { renderWithProviders } from '../../../test/helpers'
import { DailyRecapShare } from '../DailyRecapShare'

vi.mock('html-to-image', () => ({ toBlob: vi.fn() }))
vi.mock('../../../config/featureFlags', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  FF_SHARE_CARDS: true,
}))

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return (input as Request).url
}

/** Every request the recap makes, answered with an empty but valid night. */
function stubApi(recapNight: RecapNight | 'missing') {
  const seen: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = requestUrl(input)
    seen.push(url)
    if (url.includes('/league/recap-night')) {
      return recapNight === 'missing' ? new Response('not found', { status: 404 }) : jsonResponse(recapNight)
    }
    if (url.includes('/league/today')) {
      return jsonResponse({ slate_date: null, games_count: 0, movers: [], roster_health: [],
        last_nightly: { game_date: '2026-12-09', rows: 240, status: 'processed' } })
    }
    if (url.includes('/league/rank-changes')) return jsonResponse({ previous_period: 1, latest_period: 2, teams: [] })
    if (url.includes('/rankings')) {
      return jsonResponse({ averages_rankings: [], totals_rankings: [], categories: [], last_updated: '2026-12-09T09:00:00Z' })
    }
    if (url.includes('/surprises/')) return jsonResponse({ good: [], bad: [] })
    if (url.includes('/nba/scoreboard/values')) return jsonResponse({ date: '2026-12-08', categories: null, players: [] })
    if (url.includes('/league/activity')) return jsonResponse({ moves: [], teams: [] })
    if (url.includes('/players/')) return jsonResponse({ players: [], total: 0, page: 1, limit: 1200 })
    return new Response('not found', { status: 404 })
  }))
  return seen
}

beforeEach(() => {
  vi.mocked(toBlob).mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
  URL.createObjectURL = vi.fn(() => 'blob:preview')
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function openShare() {
  renderWithProviders(<DailyRecapShare />)
  await userEvent.click(screen.getByRole('button', { name: 'Share' }))
}

describe('DailyRecapShare', () => {
  it('finishes loading after a night with no games instead of hanging on "Loading the data…"', async () => {
    const seen = stubApi({
      night: { game_date: '2026-12-09', rows: 0, status: 'no_games' },
      newest: { game_date: '2026-12-09', rows: 0, status: 'no_games' },
    })
    await openShare()

    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled())
    expect(screen.getByTestId('share-notice')).toHaveTextContent('Night of Wed, Dec 9 · no NBA games')
    expect(screen.getByTestId('recap-off-night')).toHaveTextContent('No NBA games')
    // Nothing of a slate is asked for on an off night, so nothing is waited for.
    expect(seen.some(url => /rank-changes|surprises|scoreboard|activity|\/players\//.test(url))).toBe(false)
  })

  it('names the night before anything is sent, and asks for that night\'s riser and faller', async () => {
    const seen = stubApi({
      night: { game_date: '2026-12-08', rows: 240, status: 'processed' },
      newest: { game_date: '2026-12-08', rows: 240, status: 'processed' },
    })
    await openShare()

    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled())
    expect(screen.getByTestId('share-notice')).toHaveTextContent('Night of Tue, Dec 8')
    const moves = seen.find(url => url.includes('/league/rank-changes'))
    expect(moves).toContain('settled=true')
    expect(moves).toContain('night=2026-12-08')
    expect(seen.some(url => url.includes('/surprises/2026-12-08'))).toBe(true)
    expect(seen.some(url => url.includes('/nba/scoreboard/values?date=2026-12-08'))).toBe(true)
  })

  it('stays on the finished night while the newest one is not ready yet, and says so', async () => {
    const seen = stubApi({
      night: { game_date: '2026-12-08', rows: 240, status: 'processed' },
      newest: { game_date: '2026-12-09', rows: 240, status: 'processed' },
    })
    await openShare()

    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled())
    const notice = screen.getByTestId('share-notice')
    expect(notice).toHaveTextContent('Night of Tue, Dec 8')
    expect(notice).toHaveTextContent('Wed, Dec 9 not ready yet')
    // Every part is Dec 8's (the rankings range ends the day after, exclusive).
    expect(seen.some(url => /surprises\/2026-12-09|[?&]date=2026-12-09|night=2026-12-09|start_date=2026-12-09/.test(url))).toBe(false)
    expect(seen.some(url => url.includes('night=2026-12-08'))).toBe(true)
  })

  it('falls back to the hub\'s newest night on a backend without recap-night', async () => {
    const seen = stubApi('missing')
    await openShare()

    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled())
    expect(screen.getByTestId('share-notice')).toHaveTextContent('Night of Wed, Dec 9')
    expect(seen.some(url => url.includes('/surprises/2026-12-09'))).toBe(true)
  })
})
