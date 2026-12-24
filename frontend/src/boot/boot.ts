import { FF_MOBILE_REDESIGN } from '../config/featureFlags'
import { describeError, isOurError, reportCrash } from '../utils/crashReport'
import { startEarlyRequests } from './earlyRequests'
import { MAIN_STYLES } from './mainStyles'

/*
 * Runs inline in <head>, before the first paint and before any other script:
 * picks the theme and the header (src: index.html), starts the page's first
 * requests and code, and listens for scripts that fail. scripts/bootPlugin.ts
 * bundles it into index.html, so keep it small: no React, no store.
 */

/** Page address → its files in this build; filled in by the plugin. */
declare const __PAGE_FILES__: [route: string, files: string[]][]

const root = document.documentElement

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function chooseFrame() {
  const on = (name: string, active: boolean) => root.classList.toggle(name, active)
  on('dark', stored('theme') === 'dark')
  // Same rule as mobile/flag.ts, which stores ?ff= once the app runs.
  const query = new URLSearchParams(location.search).get('ff')
  const override = query === 'mobile' || (query !== 'off' && stored('fw:ff-mobile-redesign') === '1')
  on('boot-phone', FF_MOBILE_REDESIGN || override)
  on('boot-team', /^\d+$/.test(stored('fw:myTeam.id') ?? ''))
  on('boot-bare-tabs', /"labels":false/.test(stored('fw:mobile.tabBar') ?? ''))
}

/** The page's own code, side by side with the app's instead of after it. */
function preloadPage() {
  const page = __PAGE_FILES__.find(([route]) => new RegExp(route).test(location.pathname))
  for (const file of page?.[1] ?? []) {
    const link = document.createElement('link')
    link.crossOrigin = ''
    if (file.endsWith('.css')) {
      link.rel = 'preload'
      link.as = 'style'
    } else {
      link.rel = 'modulepreload'
    }
    link.href = file
    document.head.append(link)
  }
}

/** The app never started: the frame is still there, so say so in it. */
function showStartFailed() {
  document.getElementById('boot-failed')?.removeAttribute('hidden')
}

function watchForFailures() {
  window.addEventListener('error', (event) => {
    const script = event.target
    if (script instanceof HTMLLinkElement && script.matches(MAIN_STYLES)) {
      reportCrash(`Stylesheet failed to load: ${new URL(script.href).pathname}`)
      showStartFailed()
      return
    }
    if (script instanceof HTMLScriptElement) {
      // A script file that did not load. Files of extensions and others are not ours.
      if (!script.src.startsWith(location.origin)) return
      reportCrash(`Script failed to load: ${new URL(script.src).pathname}`)
      showStartFailed()
      return
    }
    if (!event.message) return
    const source = `${event.filename} ${describeError(event.error).source}`
    reportCrash(event.message, source)
    if (isOurError(event.message, source)) showStartFailed()
  }, true)
  window.addEventListener('unhandledrejection', (event) => {
    const { message, source } = describeError(event.reason)
    reportCrash(message, source)
  })
}

// One part failing must not take the others, or the page, with it.
for (const step of [watchForFailures, chooseFrame, startEarlyRequests, preloadPage]) {
  try {
    step()
  } catch (error) {
    const { message, source } = describeError(error)
    reportCrash(message, source)
  }
}
