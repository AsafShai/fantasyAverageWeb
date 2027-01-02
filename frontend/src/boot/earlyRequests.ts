import { API_BASE_URL } from '../config/api'
import { nbaSlateToday, teamOpeningNight } from '../utils/slateWindow'

/*
 * The requests a page cannot show anything without, started by the inline boot
 * script while the app's code is still downloading. The API client picks up the
 * answer (fetchEarly) instead of asking again, so each URL here must be exactly
 * the one the page asks for: e2e/opening.spec.ts fails when one is not used.
 */

/** An answer nobody picked up by then belongs to a page that was left. */
const MAX_AGE_MS = 30_000

interface EarlyRequests {
  at: number
  answers: Map<string, Promise<Response>>
}

declare global {
  interface Window { __early?: EarlyRequests }
}

const SEASON_PLAYERS = '/players/?page=1&limit=1200&time_period=season'

/** API paths to start for a page address, most important first. */
export function requestsFor(pathname: string, search: string): string[] {
  const params = new URLSearchParams(search)
  const has = (...keys: string[]) => keys.some(key => params.has(key))
  const path = pathname.replace(/(.)\/+$/, '$1')
  const page = pageRequests(path, params, has)
  // The team list is in the header of every page.
  return [...page, '/teams/']
}

function pageRequests(path: string, params: URLSearchParams, has: (...keys: string[]) => boolean): string[] {
  const id = /^\/(?:team|player)\/(\d+)$/.exec(path)?.[1]
  if (path === '/') return ['/league/summary', '/rankings?order=asc', '/league/today']
  if (path === '/rankings') return has('from', 'to') ? ['/league/summary'] : ['/rankings?order=asc', '/league/summary']
  if (path === '/players') return has('period') ? [] : [SEASON_PLAYERS]
  if (path.startsWith('/team/') && id) {
    const night = teamOpeningNight()
    return [
      ...(has('period') ? [] : [`/teams/${Number(id)}?time_period=season`]),
      '/league/summary',
      ...(has('mode', 'day') ? [] : [`/teams/${Number(id)}/roster-day${night && `?date=${night}`}`]),
    ]
  }
  if (path.startsWith('/player/') && id) return [`/nba-players/${id}`, `/nba-players/${id}/stats?time_period=season`]
  if (path === '/box-scores') {
    return [`/nba/scoreboard?date=${encodeURIComponent(params.get('date') || nbaSlateToday())}`, '/nba/season']
  }
  if (path === '/fantasy-night') {
    const date = params.get('date')
    return [date ? `/nba/scoreboard?date=${encodeURIComponent(date)}` : '/nba/scoreboard', SEASON_PLAYERS]
  }
  return []
}

export function startEarlyRequests({ pathname, search }: Location = window.location) {
  const answers = new Map<string, Promise<Response>>()
  for (const path of requestsFor(pathname, search)) {
    const url = API_BASE_URL + path
    // Same header as the API client, so the server and its caches see the same request.
    const answer = fetch(url, { headers: { accept: 'application/json' } })
    // A failure is handled when the page asks; until then it is not an error.
    answer.catch(() => {})
    answers.set(new URL(url, window.location.href).href, answer)
  }
  window.__early = { at: Date.now(), answers }
}

/** `fetch` for the API client: the early answer when there is one, once. */
export function fetchEarly(request: Request): Promise<Response> {
  const early = window.__early
  // The API client leaves a bare "?" after an address with no parameters.
  const url = request.url.replace(/\?$/, '')
  const answer = request.method === 'GET' ? early?.answers.get(url) : undefined
  if (!early || !answer) return fetch(request)
  early.answers.delete(url)
  if (Date.now() - early.at > MAX_AGE_MS) return fetch(request)
  return answer.catch(() => fetch(request))
}
