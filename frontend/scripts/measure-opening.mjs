/*
 * How fast the site opens on a slow phone and on a desktop.
 *
 *   VITE_API_BASE_URL=http://localhost:8000/api npx vite build
 *   node scripts/measure-opening.mjs dist [runs]
 *
 * Serves the build (gzip, like the real host) and the e2e fixtures as the API,
 * then opens each page with a 4x slower CPU and an 8 Mbit/s, 100 ms line, in a
 * fresh browser profile every time. Prints the median of the runs. Nothing
 * outside this machine is contacted.
 */
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { chromium, devices } from '@playwright/test'

const dist = resolve(process.argv[2] ?? 'dist')
const runs = Number(process.argv[3] ?? 3)
const SITE_PORT = 4180
const API_PORT = 8000
const API_DELAY_MS = 150
const SETTLE_MS = 500

// Each page with a name that only its loaded content shows.
const PAGES = [['Home', '/', 'Fantasy One'], ['Team', '/team/1', 'Fantasy One'], ['Players', '/players', 'Alpha Star']]
const VIEWS = [
  ['phone', { ...devices['iPhone 13'], defaultBrowserType: undefined }],
  ['desktop', { viewport: { width: 1280, height: 800 } }],
]
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json',
}

const zipped = new Map()
function send(res, type, body, headers = {}) {
  res.writeHead(200, { 'content-type': type, 'content-encoding': 'gzip', ...headers })
  res.end(body)
}
const site = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname
  let file = join(dist, path)
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html')
  if (!zipped.has(file)) zipped.set(file, gzipSync(readFileSync(file)))
  send(res, TYPES[extname(file)] ?? 'application/octet-stream', zipped.get(file))
})

/** The e2e fixtures hold a row or two; a league has 12 teams, 13 players each, and hundreds of players. */
const FULL_LISTS = { players: 400, averages_rankings: 12, totals_rankings: 12, roster_health: 12, movers: 12 }
function fixture(name) {
  const data = JSON.parse(readFileSync(new URL(`../e2e/fixtures/${name}.json`, import.meta.url)))
  for (const [key, size] of Object.entries(FULL_LISTS)) {
    const rows = data[key]
    if (!Array.isArray(rows) || rows.length === 0) continue
    const wanted = key === 'players' && name !== 'players' ? 13 : size
    data[key] = Array.from({ length: Math.max(wanted, rows.length) }, (_, i) => i < rows.length ? rows[i] : again(rows[i % rows.length], i))
  }
  return gzipSync(JSON.stringify(data))
}
function again(row, i) {
  const copy = structuredClone(row)
  for (const item of [copy, copy.team]) {
    if (!item) continue
    if (item.player_id != null) item.player_id = 90000 + i
    if (item.team_id != null && item.player_name == null) item.team_id = 100 + i
    if (item.player_name) item.player_name = `Other Player ${i}`
    if (item.team_name) item.team_name = `Other Team ${i}`
  }
  return copy
}

const API = Object.fromEntries(Object.entries({
  '/league/summary': 'league-summary', '/league/today': 'today-hub', '/rankings': 'rankings',
  '/players': 'players', '/teams': 'teams', '/teams/1': 'team-detail', '/teams/1/roster-day': 'team-roster-day',
  '/nba/schedule': 'schedule', '/matchups/upcoming-dates': 'upcoming-dates',
  '/matchups/current-slate-date': 'current-slate-date', '/matchups/today': 'matchups',
}).map(([path, name]) => [path, fixture(name)]))
const api = createServer((req, res) => {
  const cors = { 'access-control-allow-origin': '*' }
  const path = new URL(req.url, 'http://x').pathname.replace(/^\/api/, '').replace(/(.)\/$/, '$1')
  setTimeout(() => {
    if (API[path]) return send(res, 'application/json', API[path], cors)
    res.writeHead(404, { ...cors, 'content-type': 'application/json' }).end('{"detail":"Not found"}')
  }, API_DELAY_MS)
})

async function open(browser, view, path, text) {
  const context = await browser.newContext(view)
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setBlockedURLs', { urls: ['https://*', 'http://a.espncdn.com/*'] })
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 100, downloadThroughput: 1_000_000, uploadThroughput: 250_000,
  })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.addInitScript(wanted => {
    const look = () => {
      if (document.getElementById('root')?.textContent.includes(wanted)) window.__content = performance.now()
      else requestAnimationFrame(look)
    }
    look()
    window.__shifts = []
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shifts.push({ value: e.value, at: Math.round(e.startTime), nodes: e.sources?.map(s => String(s.node?.className ?? s.node?.nodeName).slice(0, 50)) })
    }).observe({ type: 'layout-shift', buffered: true })
  }, text)
  await page.goto(`http://localhost:${SITE_PORT}${path}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(SETTLE_MS)
  const result = await page.evaluate(port => {
    const paint = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0
    const files = performance.getEntriesByType('resource')
    const calls = files.filter(f => f.name.includes(`:${port}/`)).map(f => f.startTime)
    const content = window.__content ?? NaN
    const own = [...performance.getEntriesByType('navigation'), ...files.filter(f => f.name.startsWith(location.origin) && f.startTime < content)]
    const kb = own.reduce((sum, f) => sum + f.encodedBodySize, 0) / 1000
    return { paint, content, kb, api: Math.min(...calls), shift: window.__shifts.reduce((s, e) => s + e.value, 0), shifts: window.__shifts }
  }, API_PORT)
  await context.close()
  return result
}

const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

await Promise.all([[site, SITE_PORT], [api, API_PORT]].map(([server, port]) => new Promise(done => server.listen(port, done))))
// CHROMIUM_PATH: a browser other than the one Playwright downloads.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  console.log('| Page | Something shows | Real content | First API request | Layout shift | Site files, compressed |\n| --- | --- | --- | --- | --- | --- |')
  for (const [viewName, view] of VIEWS) {
    for (const [name, path, text] of PAGES) {
      const results = []
      for (let i = 0; i < runs; i++) results.push(await open(browser, view, path, text))
      const pick = key => median(results.map(r => r[key]))
      console.log(`| ${name}, ${viewName} | ${Math.round(pick('paint'))} ms | ${Math.round(pick('content'))} ms | ${Math.round(pick('api'))} ms | ${pick('shift').toFixed(3)} | ${Math.round(pick('kb'))} KB |`)
      if (process.env.SHIFTS) console.log(JSON.stringify(results[0].shifts.filter(s => s.value > 0.002)))
    }
  }
} finally {
  await browser.close()
  site.close()
  api.close()
}
