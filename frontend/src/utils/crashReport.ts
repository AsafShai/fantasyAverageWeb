import { API_BASE_URL } from '../config/api'

/*
 * Tells our own backend that a page crashed: message, page path, app version
 * and browser, one log line. Nothing about the person, no query string, and
 * reporting never throws. The inline boot script listens for script failures;
 * ErrorBoundary reports what React catches.
 */

/** Per page load, for each of the two callers. */
const MAX_REPORTS = 5
const MAX_MESSAGE = 300

const EXTENSION = /\b(?:chrome|moz|safari|safari-web|ms-browser)-extension:\/\//i
/** Not a fault of the page: no detail given, or a harmless browser notice. */
const NOISE = /^(?:Uncaught )?(?:Script error\.?$|ResizeObserver loop|AbortError)/i

const sent = new Set<string>()

/** First match wins: most browsers also name the ones they are built on. */
const BROWSERS: [string, RegExp][] = [
  ['Edge', /Edg\w*\/(\d+)/],
  ['Opera', /OPR\/(\d+)/],
  ['Samsung', /SamsungBrowser\/(\d+)/],
  ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
  ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
  ['Safari', /Version\/(\d+).*Safari/],
]

/** "Chrome 140 Android": enough to reproduce, not enough to recognise someone. */
export function shortBrowser(ua: string): string {
  const system = (/Android/.exec(ua) ?? /iPhone|iPad|Windows|Mac OS X|CrOS|Linux/.exec(ua))?.[0] ?? ''
  for (const [name, pattern] of BROWSERS) {
    const version = pattern.exec(ua)?.[1]
    if (version) return `${name} ${version} ${system}`.trim()
  }
  return `Other ${system}`.trim()
}

/** Web addresses lose their query, e-mail addresses go away. */
function clean(message: string): string {
  return message
    .replace(/(https?:\/\/[^\s?#"')]+)[?#][^\s"')]*/g, '$1')
    .replace(/[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+/g, '[email]')
    .slice(0, MAX_MESSAGE)
}

/** False for errors that did not come from this site's own code. */
export function isOurError(message: string, source = ''): boolean {
  if (!message || NOISE.test(message)) return false
  return !EXTENSION.test(message) && !EXTENSION.test(source)
}

export function describeError(error: unknown): { message: string; source: string } {
  if (error instanceof Error) return { message: `${error.name}: ${error.message}`, source: error.stack ?? '' }
  return { message: typeof error === 'string' ? error : '', source: '' }
}

export function reportCrash(rawMessage: string, source = ''): void {
  try {
    const message = clean(rawMessage)
    if (!isOurError(message, source) || sent.size >= MAX_REPORTS || sent.has(message)) return
    sent.add(message)
    fetch(`${API_BASE_URL}/client-errors`, {
      method: 'POST',
      // text/plain needs no CORS preflight; keepalive outlives a page that closes.
      headers: { 'content-type': 'text/plain' },
      keepalive: true,
      credentials: 'omit',
      body: JSON.stringify({
        message,
        path: window.location.pathname.slice(0, 200),
        version: __APP_VERSION__,
        browser: shortBrowser(navigator.userAgent).slice(0, 60),
      }),
    }).catch(() => {})
  } catch {
    // Reporting must never be what breaks the page.
  }
}
