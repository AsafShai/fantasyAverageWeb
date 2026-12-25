import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Page, Route } from '@playwright/test'
import { test, expect, isMobile } from './support/test'
import { API_BASE_URL, mockApi } from './support/mockApi'
import { PROFILE_ID, mockProfileApis } from './support/profileMock'

// What happens before the app runs: the frame drawn by index.html, the early
// requests, and what is shown and reported when a script or a page fails.

const phone = (page: Page, path: string) => (isMobile(page) ? `${path}?ff=mobile` : path)

/** The app's first script: the source file on the dev server, a bundle in a build. */
const APP_SCRIPT = /\/(src\/main\.tsx|assets\/index-[^/]*\.js)(\?|$)/

/** Holds the app back until `release`, so the frame can be looked at. */
async function holdApp(page: Page) {
  let release = () => {}
  const held = new Promise<void>(done => { release = done })
  await page.route(APP_SCRIPT, async route => { await held; await route.continue() })
  return release
}

const box = (page: Page, selector: string) => page.locator(selector).filter({ visible: true }).first().boundingBox()

for (const theme of ['light', 'dark']) {
  test(`the frame is where the app puts its header, ${theme}`, async ({ page }) => {
    await page.route(/fonts\.googleapis/, route => route.abort())
    await page.addInitScript(value => localStorage.setItem('theme', value), theme)
    const release = await holdApp(page)
    await page.goto(phone(page, '/'), { waitUntil: 'commit' })
    const pairs = isMobile(page)
      ? [['.b-phone', '.mr-hdr'], ['.b-brand > span', '.mr-brand'], ['.b-phone .b-moon', '.mr-hdr-btn >> nth=1'], ['.b-tabs', '.mr-tabbar']]
      : [
          ['.b-bar', 'nav'], ['.b-logo', 'nav a'], ['.b-select', 'nav select'], ['.b-search', 'nav button[title^="Search"]'],
          ['.b-moon', 'nav button[aria-label="Toggle dark mode"]'],
          ...Array.from({ length: 6 }, (_, i) => [`.b-group >> nth=${i}`, `nav button[aria-haspopup] >> nth=${i}`]),
        ]
    const look = (selector: string) => page.locator(selector).filter({ visible: true }).first()
      .evaluate(e => getComputedStyle(e).backgroundColor)
    await expect(page.locator(pairs[0][0])).toBeVisible()
    const before = []
    for (const [frame] of pairs) before.push(await box(page, frame))
    const colour = await look(pairs[0][0])

    release()
    await expect(page.locator('#boot')).toHaveCount(0)
    expect(await look(pairs[0][1])).toBe(colour)
    for (const [i, [frame, app]] of pairs.entries()) {
      const after = await box(page, app)
      for (const side of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(after![side] - before[i]![side]), `${frame} → ${app}: ${side}`).toBeLessThanOrEqual(1)
      }
    }
  })
}

const PAGES = ['/', '/rankings', '/team/1', '/players', `/player/${PROFILE_ID}`, '/box-scores', '/fantasy-night']

for (const path of PAGES) {
  test(`every early request of ${path} is used, once`, async ({ page }) => {
    if (path.startsWith('/player/')) await mockProfileApis(page)
    if (path === '/fantasy-night') await mockApi(page, { '/nba/scoreboard': { date: '2026-10-18', games: [], next_tip: null } })
    const asked: string[] = []
    page.on('request', request => { if (request.url().startsWith(API_BASE_URL)) asked.push(request.url().replace(/\?$/, '')) })
    await page.goto(phone(page, path))
    await expect.poll(() => page.evaluate(() => [...((window as { __early?: { answers: Map<string, unknown> } }).__early?.answers.keys() ?? ['no early requests'])])).toEqual([])
    const early = asked.slice(0, 3)
    for (const url of early) expect(asked.filter(u => u === url), url).toHaveLength(1)
  })
}

test('a script that fails to load leaves a way to reload, and is reported', async ({ page }) => {
  const reports: string[] = []
  await page.route(`${API_BASE_URL}/client-errors`, route => { reports.push(route.request().postData() ?? ''); return route.fulfill({ status: 204 }) })
  await page.route(APP_SCRIPT, route => route.abort())
  await page.goto('/players?q=someone')
  await expect(page.getByRole('alert')).toContainText('Something went wrong')
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible()
  await expect.poll(() => reports.length).toBe(1)
  expect(JSON.parse(reports[0])).toMatchObject({ message: expect.stringMatching(/^Script failed to load: \/(src\/main\.tsx|assets\/index-.*\.js)$/), path: '/players' })
})

test('a page that crashes keeps the header, is reported once, and other pages still open', async ({ page }) => {
  const reports: string[] = []
  await mockApi(page, {
    '/league/today': { slate_date: 5, games_count: 1, movers: 'broken', roster_health: 'broken' },
    '/client-errors': (route: Route) => { reports.push(route.request().postData() ?? ''); return route.fulfill({ status: 204 }) },
  })
  await page.goto(phone(page, '/'))
  await expect(page.getByRole('alert')).toContainText('Something went wrong')
  await expect.poll(() => reports.length).toBe(1)

  if (isMobile(page)) await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Teams' }).click()
  else {
    await page.getByRole('navigation').getByRole('button', { name: /Players/ }).click()
    await page.getByRole('menuitem', { name: 'Players', exact: true }).click()
  }
  await expect(page.getByRole('heading', { level: 1, name: /Teams|Players/ })).toBeVisible()
  await expect(page).toHaveTitle(/(Teams|Players) · Fantasy League/)
})

test('player and team pages carry the name in the title', async ({ page }) => {
  await page.goto(phone(page, '/team/1'))
  await expect(page).toHaveTitle('Fantasy One · Fantasy League')
})

/** Builds the site into `outDir`. Vite refuses to build while another build runs, so this waits for that one to end. */
async function buildSite(outDir: string) {
  for (;;) {
    try {
      await promisify(execFile)('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'], { cwd: join(import.meta.dirname, '..') })
      return
    } catch (error) {
      if (!String((error as { stderr?: string }).stderr).includes('Found another Vite build process')) throw error
      await new Promise(done => setTimeout(done, 500))
    }
  }
}

/*
 * The dev server loads styles its own way, so these run on a production build,
 * answered from disk in place of the server. Not CI's shared build: that one has
 * test-only flags.
 */
test.describe('production build', () => {
  // One worker for these tests, so they share one build.
  test.describe.configure({ mode: 'default' })

  let dist: string

  test.beforeAll(async () => {
    test.setTimeout(60_000)
    dist = mkdtempSync(join(tmpdir(), 'opening-build-'))
    await buildSite(dist)
  })
  test.afterAll(() => rmSync(dist, { recursive: true, force: true }))

  test.beforeEach(async ({ page, baseURL }) => {
    await page.route(`${baseURL}/**`, route => {
      const file = join(dist, new URL(route.request().url()).pathname)
      return route.fulfill({ path: existsSync(file) && statSync(file).isFile() ? file : join(dist, 'index.html') })
    })
  })

  /** 'main' for the app's stylesheets, 'page' for the ones pages bring, in cascade order. */
  const cascade = (page: Page) => page.evaluate(() => [...document.styleSheets]
    .filter(sheet => sheet.href?.startsWith(location.origin))
    .map(sheet => ((sheet.ownerNode as Element).hasAttribute('data-main-styles') ? 'main' : 'page')))

  test('page styles come after the main ones, on the first page and the next', async ({ page }) => {
    await page.goto(phone(page, '/'))
    await expect(page.getByText('Rank movers')).toBeVisible()
    const first = await cascade(page)
    expect(first).toContain('page')
    expect(first).toEqual([...first].sort())

    if (isMobile(page)) await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Player Ranks' }).click()
    else {
      await page.getByRole('navigation').getByRole('button', { name: /Players/ }).click()
      await page.getByRole('menuitem', { name: /Player Rankings/ }).click()
    }
    await expect(page).toHaveURL(/player-rankings/)
    await expect.poll(async () => (await cascade(page)).length).toBeGreaterThan(first.length)
    const second = await cascade(page)
    expect(second).toEqual([...second].sort())
  })

  test('the frame shows while the styles load, and the app waits for them', async ({ page }) => {
    let release = () => {}
    const held = new Promise<void>(done => { release = done })
    await page.route('**/assets/index-*.css', async route => { await held; await route.fallback() })
    await page.goto(phone(page, '/'), { waitUntil: 'commit' })
    await expect(page.locator(isMobile(page) ? '.b-phone' : '.b-bar')).toBeVisible()
    await page.waitForTimeout(500)
    await expect(page.locator('#boot')).toHaveCount(1)
    release()
    await expect(page.locator('#boot')).toHaveCount(0)
  })
})
