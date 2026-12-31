import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { API_BASE_URL, fixture } from './support/mockApi'
import type { Page } from '@playwright/test'

/** Until the site's font is in, or when it is blocked, the page is drawn in the phone's own, which can be wider. */
const widerFont = (page: Page) => page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
  document.head.append(Object.assign(document.createElement('style'), { textContent: '.mr-tm-p-who * { font-family: "DejaVu Sans", Verdana, monospace !important; }' }))
}))

// Step 4 of the mobile redesign: Teams list + Team page on a phone.

test('desktop: the players on the left, the rest of the team in the right column', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await page.goto('/team/1?ff=mobile')
  await expect(page.getByRole('heading', { level: 1, name: /Fantasy One/ })).toBeVisible()
  await expect(page.getByTestId('mobile-team-page')).toHaveCount(0)
  const roster = page.getByRole('region', { name: 'Roster', exact: true })
  const summary = page.getByRole('region', { name: 'Team summary' })
  await expect(roster.getByTestId('team-row').first()).toBeVisible()
  await expect(summary.getByRole('listitem', { name: 'PTS: 1 points' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Shooting and averages' })).toBeVisible()
  await expect(page.getByRole('tab')).toHaveCount(0)
  await expect(page).not.toHaveURL(/tab=/)
  const left = (await roster.boundingBox())!
  const right = (await summary.boundingBox())!
  expect(right.x).toBeGreaterThan(left.x + left.width)
  expect(Math.abs(right.y - left.y)).toBeLessThanOrEqual(2)
})

// 980px is what a phone reports when it asks for the desktop site.
test('desktop at 980px: the menu fits, and the cards pack under the players', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  const detail = fixture<Record<string, unknown>>('team-detail')
  const slot = { games_used: 11, cap: 82, remaining: 71 }
  await page.route(url => url.pathname.endsWith('/teams/1'), (route) => route.fulfill({
    json: { ...detail, slot_usage: { PG: slot, SG: slot, SF: slot, PF: slot, C: slot, G: slot, F: slot, UTIL: { games_used: 31, cap: 246, remaining: 215 } } },
  }))
  await page.setViewportSize({ width: 980, height: 900 })
  await page.goto('/team/1')
  const box = async (name: string) => (await page.getByRole('region', { name, exact: true }).boundingBox())!
  await expect(page.getByTestId('team-row').first()).toBeVisible()
  const [roster, summary, slots, shooting] = [await box('Roster'), await box('Team summary'), await box('Slot usage'), await box('Shooting and averages')]
  expect(summary.y).toBeGreaterThan(roster.y + roster.height)
  expect(slots.x).toBeGreaterThan(summary.x + summary.width)
  expect(Math.abs(slots.y - summary.y)).toBeLessThanOrEqual(1)
  // Right under the summary, not under the long card beside it.
  expect(shooting.x).toBeCloseTo(summary.x, 0)
  expect(shooting.y - (summary.y + summary.height)).toBeLessThanOrEqual(20)
  const menu = page.getByRole('navigation', { name: 'Main' })
  expect(await menu.evaluate(nav => [...nav.querySelectorAll('*')].some(el => getComputedStyle(el).overflowX === 'auto' && el.scrollWidth > el.clientWidth + 1))).toBe(false)
  await expectNoHorizontalScroll(page)
})

test('the narrowest desktop window: menu and players fit in every view', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await page.addInitScript(() => localStorage.setItem('fw:myTeam.id', '1'))
  await page.setViewportSize({ width: 768, height: 900 })
  for (const query of ['', '?day=2026-11-02', '?mode=schedule', '?mode=stats&period=last_15']) {
    await page.goto(`/team/1${query}`)
    await expect(page.getByTestId('team-row').first()).toBeVisible()
    const cut = await page.evaluate(() => [...document.querySelectorAll('nav[aria-label="Main"] *, .mr-tm-desk-box')]
      .filter(el => getComputedStyle(el).overflowX === 'auto' && el.scrollWidth > el.clientWidth + 1).map(el => el.className))
    expect(cut, query).toEqual([])
    await expectNoHorizontalScroll(page)
  }
})

test('a link to a night months ahead opens with that night in view', async ({ page }) => {
  // The end of the season is known only after the page is drawn.
  const schedule = fixture<{ calendar_days: unknown[] } & Record<string, unknown>>('schedule')
  await page.route(`${API_BASE_URL}/nba/schedule*`, async (route) => {
    await new Promise(done => setTimeout(done, 800))
    await route.fulfill({ json: { ...schedule, calendar_days: [...schedule.calendar_days, { date: '2027-04-11', slate_size: 15 }] } })
  })
  // The season's last night is the last one in the strip, where the Today button lies over the dates.
  await page.goto('/team/1?day=2027-04-11')
  const picked = page.getByTestId('night-strip').getByRole('button', { pressed: true })
  await expect(picked).toHaveAccessibleName(/April 11/)
  await expect(picked).toBeInViewport({ ratio: 1 })
  const today = page.locator('.mr-tm-strip-box').getByRole('button', { name: 'Today', exact: true })
  const [day, over] = [(await picked.boundingBox())!, (await today.boundingBox())!]
  expect(day.x + day.width).toBeLessThanOrEqual(over.x + 6)
})

test('desktop: no option button is left alone on a second line', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  for (const width of [768, 1130, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    for (const query of ['', '?mode=stats&period=season', '?mode=stats&period=season&sort=pts&order=desc']) {
      await page.goto(`/team/1${query}`)
      await expect(page.getByTestId('team-row').first()).toBeVisible()
      const views = (await page.getByRole('radiogroup', { name: 'What the table shows' }).boundingBox())!
      const middles = await page.locator('.mr-tm-tools-end > *').evaluateAll(all => all.map(el => { const box = el.getBoundingClientRect(); return Math.round((box.top + box.bottom) / 2) }))
      expect(Math.max(...middles) - Math.min(...middles), `${width}px ${query}`).toBeLessThanOrEqual(2)
      // With room to spare they share the line with the views, sorted or not.
      if (width >= 1440) expect(Math.abs(middles[0] - (views.y + views.height / 2)), `${width}px ${query}`).toBeLessThanOrEqual(2)
    }
  }
})

test('desktop: the menu fits at every width once a team is chosen', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await page.addInitScript(() => localStorage.setItem('fw:myTeam.id', '1'))
  await page.goto('/team/1')
  const menu = page.getByRole('navigation', { name: 'Main' })
  await expect(menu.getByRole('link', { name: /my team/i })).toBeVisible()
  for (const width of [768, 860, 939, 940, 1024, 1080, 1130, 1179, 1180, 1279, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await menu.evaluate(nav => [...nav.querySelectorAll('*')]
      .filter(el => getComputedStyle(el).overflowX === 'auto' && el.scrollWidth > el.clientWidth).map(el => `${el.clientWidth} of ${el.scrollWidth}`)), `${width}px`).toEqual([])
  }
})

test('desktop: the column on the right moves with the page to its end, and nothing in it is cut', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/team/1')
  await expect(page.getByTestId('team-row').first()).toBeVisible()
  const rail = page.getByRole('complementary', { name: 'Team numbers' })
  const summary = rail.getByRole('region', { name: 'Team summary' })
  await expect(summary).toBeInViewport()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(rail.getByRole('region', { name: 'Shooting and averages' })).toBeInViewport({ ratio: 1 })
  expect(await rail.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1)
})

test('desktop: the heading with the totals stays in view while the players scroll', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await page.setViewportSize({ width: 1280, height: 500 })
  await page.goto('/team/1')
  const heading = page.getByTestId('team-board').getByRole('columnheader', { name: /^Starters/ })
  await expect(heading).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 300))
  await expect(heading).toBeInViewport()
  const strip = (await page.getByTestId('night-strip').boundingBox())!
  expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(strip.y + strip.height)
})

test.describe('phone Teams + Team page', () => {
  test.skip(({ page }) => !isMobile(page), 'phone only')

  test.beforeEach(async ({ page }) => {
    await page.route(`${API_BASE_URL}/league/rank-changes*`, (route) =>
      route.fulfill({
        json: { previous_period: 1, latest_period: 2, teams: [{ team_id: 1, team_name: 'Fantasy One', rank_delta: -2, total_delta: -3, gp_delta: 4, categories: {} }] },
      }),
    )
    await page.goto('/?ff=mobile')
    await expect(page.locator('.mr-shell')).toBeVisible()
  })

  test('Teams list: one row per team, opens the team page', async ({ page }) => {
    await page.goto('/teams')
    await expect(page.getByRole('heading', { name: 'Teams', level: 1 })).toBeVisible()
    const rows = page.locator('.mr-tm-row')
    await expect(rows).toHaveCount(fixture<unknown[]>('teams').length)
    await expect(rows.first()).toContainText('Team #1')
    await expectNoHorizontalScroll(page)
    await rows.first().click()
    await expect(page).toHaveURL(/\/team\/1$/)
    await expect(page.getByTestId('mobile-team-page')).toBeVisible()
  })

  test('header, tabs and Team Statistics', async ({ page }) => {
    await page.goto('/team/1')
    const head = page.getByTestId('mobile-team-page')
    await expect(head.getByRole('heading', { level: 1, name: 'Fantasy One' })).toBeVisible()
    await expect(head.getByRole('button', { name: /#1.*80 pts/ })).toBeVisible()
    await expect(head.getByRole('button', { name: /Share/ })).toBeVisible()
    await expect(head.getByRole('link', { name: /Open on ESPN/ })).toHaveAttribute('href', 'https://fantasy.espn.com')

    await expect(page.getByRole('tab', { name: 'Roster' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('team-row').first()).toBeVisible()
    await page.getByRole('tab', { name: 'Team Statistics' }).click()
    await expect(page).toHaveURL(/tab=stats/)
    await expect(page.getByText('▼2 since yesterday')).toBeVisible()
    await expect(page.getByRole('listitem', { name: 'PTS: 1 points' })).toBeVisible()
    await expect(page.getByText('100/200 (50.00%)')).toBeVisible()
    await expectNoHorizontalScroll(page)
    await page.reload()
    await expect(page.getByRole('tab', { name: 'Team Statistics' })).toHaveAttribute('aria-selected', 'true')
  })

  // Each page brings its own styles, and they stay when the next page opens.
  test('coming from Home, the dates stay one row of equal height', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.mr-today').first()).toBeVisible()
    const tabbar = page.getByRole('navigation', { name: 'Main' })
    await tabbar.getByRole('link', { name: 'Teams' }).click()
    await page.getByRole('main').getByRole('link', { name: /Fantasy One/ }).first().click()
    const nights = page.getByTestId('night-strip').getByRole('button')
    await expect(nights.first()).toBeAttached()
    const heights = await nights.evaluateAll(all => [...new Set(all.map(night => Math.round(night.getBoundingClientRect().height)))])
    expect(heights).toHaveLength(1)
    expect(heights[0]).toBeLessThan(80)
  })

  for (const width of [360, 384, 412]) test(`every view fits its row at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 })
    await page.goto('/team/1')
    const views = page.getByRole('radiogroup', { name: 'What the table shows' })
    await expect(views.getByRole('radio', { name: 'Custom' })).toBeInViewport({ ratio: 1 })
    expect(await views.evaluate(row => row.scrollWidth - row.clientWidth)).toBeLessThanOrEqual(0)
  })

  for (const width of [360, 384, 412]) for (const font of ['the site font', 'a wider font']) test(`a status never cuts the name at ${width}px, ${font}`, async ({ page }) => {
    if (font === 'a wider font') await widerFont(page)
    const day = fixture<{ players: Array<Record<string, unknown>> } & Record<string, unknown>>('team-roster-day')
    const names = ['Ryan Rollins', 'Anthony Edwards', 'Nickeil Alexander-Walker', 'Shai Gilgeous-Alexander', 'Giannis Antetokounmpo', 'Juan Toscano-Anderson']
    const today = { ...day, is_today: true, date: '2026-10-19', last_date: '2026-10-19', players: day.players.map((p, i) => ({ ...p, player_name: names[i], status: 'scheduled', stats: null })) }
    await page.route(`${API_BASE_URL}/teams/1/roster-day*`, (route) => route.fulfill({ json: today }))
    await page.route(`${API_BASE_URL}/injuries/badges*`, (route) => route.fulfill({ json: { badges: names.map(player => ({ player, status: 'Day-To-Day', source: 'espn' })) } }))
    await page.setViewportSize({ width, height: 700 })
    await page.goto('/team/1')
    await expect(page.getByTestId('team-row').getByText('DTD')).toHaveCount(names.length)
    const cut = await page.getByTestId('team-row').evaluateAll(rows => rows.map(row => {
      const name = row.querySelector<HTMLElement>('.mr-tm-pname')!
      const over = name.getBoundingClientRect().right - row.querySelector('th')!.getBoundingClientRect().right
      return name.scrollWidth > name.clientWidth || over > 0.5 ? name.textContent : null
    }).filter(Boolean))
    expect(cut).toEqual([])
  })

  test('on its side only the headings stay, and the players get the screen', async ({ page }) => {
    await page.setViewportSize({ width: 721, height: 340 })
    await page.goto('/team/1')
    const rows = page.getByTestId('team-row')
    await expect(rows.first()).toBeAttached()
    const strip = page.getByRole('group', { name: 'Sort the players' })
    await rows.first().evaluate(row => window.scrollTo(0, row.getBoundingClientRect().top + window.scrollY - 40))
    await expect.poll(async () => Math.round((await strip.boundingBox())!.y)).toBe(0)
    const [head, bar] = [(await strip.boundingBox())!, (await page.locator('.mr-tabbar').boundingBox())!]
    expect(bar.height).toBeLessThanOrEqual(45)
    // At least three players of a live night, the tallest rows.
    expect(bar.y - head.height).toBeGreaterThan(3 * 72)
    await expectNoHorizontalScroll(page)
  })

  for (const width of [360, 412]) for (const font of ['the site font', 'a wider font']) test(`the on-court mark and a late clock fit at ${width}px, ${font}`, async ({ page }) => {
    if (font === 'a wider font') await widerFont(page)
    const day = fixture<{ players: Array<Record<string, unknown>> } & Record<string, unknown>>('team-roster-day')
    const live = { active: true, period: 24, as_of: '2026-10-20T01:42:00Z', games_total: 4, games_live: 4, games_final: 0, official_updated_at: null }
    const game = { status: 'live', detail: '12:00 - 2OT', start_time: '2026-10-19T23:00:00Z', team_score: 112, opp_score: 104, won: null }
    await page.route(`${API_BASE_URL}/teams/1/roster-day*`, (route) => route.fulfill({ json: {
      ...day, is_today: true, live, date: '2026-10-19', last_date: '2026-10-19',
      players: day.players.map(p => ({ ...p, opponent: 'NOP', status: 'live', game, on_court: true })),
    } }))
    await page.setViewportSize({ width, height: 700 })
    await page.goto('/team/1')
    const now = page.getByTestId('team-row').locator('.mr-tm-now')
    await expect(now.first()).toHaveText('On the court12:00 - 2OT')
    expect(await now.evaluateAll(all => all.filter(el => el.getBoundingClientRect().right > el.closest('th')!.getBoundingClientRect().right).length)).toBe(0)
  })

  test('periods and the schedule live in the URL; a column sorts; players can be left out', async ({ page }) => {
    await page.goto('/team/1')
    await expect(page).not.toHaveURL(/tab=|mode=/)
    await expect(page.getByTestId('team-row')).toHaveCount(fixture<{ players: unknown[] }>('team-roster-day').players.length)
    await expect(page.getByTestId('roster-day-moves')).toBeVisible()

    const views = page.getByRole('radiogroup', { name: 'What the table shows' })
    await views.getByRole('radio', { name: 'Season' }).click()
    await expect(page).toHaveURL(/mode=stats/)
    const board = page.getByTestId('team-board')
    await expect(board.getByTestId('team-row')).toHaveCount(2)
    await page.getByRole('button', { name: 'Sort by points' }).click()
    await expect(page).toHaveURL(/sort=pts/)
    await expect(board.getByRole('columnheader', { name: 'points' })).toHaveAttribute('aria-sort', 'descending')
    await page.getByRole('button', { name: 'Back to lineup order' }).click()
    await expect(page).not.toHaveURL(/sort=/)

    await page.getByRole('button', { name: 'View options' }).click()
    await page.getByRole('switch', { name: /Choose who counts/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText('2 players', { exact: true }).first()).toBeVisible()
    await page.getByRole('checkbox', { name: /Bench Guy/ }).uncheck()
    await expect(page.getByText('1 player', { exact: true })).toBeVisible()

    await views.getByRole('radio', { name: 'Schedule' }).click()
    await expect(page).toHaveURL(/mode=schedule/)
    await expect(board.locator('thead th')).toHaveCount(8)
    await page.getByRole('radio', { name: '14 days' }).click()
    await expect(board.locator('thead th')).toHaveCount(15)
    await expectNoHorizontalScroll(page)
    await page.reload()
    await expect(views.getByRole('radio', { name: 'Schedule' })).toHaveAttribute('aria-checked', 'true')
  })

  for (const width of [360, 375, 390, 430]) test(`numbers keep their size and slide under a fixed player at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 })
    await page.goto('/team/1')
    const row = page.getByTestId('team-row').first()
    const who = row.getByRole('rowheader')
    const cell = row.locator('td').first()
    expect((await cell.boundingBox())!.width).toBeGreaterThanOrEqual(36)
    const before = (await who.boundingBox())!.x
    await page.getByRole('button', { name: 'Slide to the last columns' }).click()
    await expect.poll(async () => (await cell.boundingBox())!.x).toBeLessThan(0)
    expect((await who.boundingBox())!.x).toBeCloseTo(before, 0)
    // The heading slid with it.
    const head = page.getByRole('button', { name: 'Sort by minutes' })
    const minutes = row.locator('td').nth(1)
    await expect.poll(async () => Math.abs((await head.boundingBox())!.x - (await minutes.boundingBox())!.x)).toBeLessThanOrEqual(1.5)
    await expectNoHorizontalScroll(page)
  })

  test('the nights and the headings stay under the bar while the players scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 500 })
    await page.goto('/team/1')
    await expect(page.getByTestId('team-row').first()).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, 400))
    await expect(page.getByTestId('night-strip')).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: 'Sort by points' })).toBeAttached()
    const strip = (await page.getByTestId('night-strip').boundingBox())!
    const bar = (await page.locator('.mr-hdr').boundingBox())!
    expect(strip.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1)
  })

  test('changed weights are in the stripe, and leave the views their whole row', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('fw:playerRankings.weights', JSON.stringify({ PTS: 0 })))
    await page.goto('/team/1?mode=stats')
    await expect(page.getByTestId('weights-stripe')).toContainText('PTS punt')
    const views = page.getByRole('radiogroup', { name: 'What the table shows' })
    expect((await views.boundingBox())!.width).toBeGreaterThan(300)
    await expectNoHorizontalScroll(page)
  })

  test("tonight's opponent opens the matchup sheet; back closes it first", async ({ page }) => {
    const day = fixture<{ players: Array<Record<string, unknown>> } & Record<string, unknown>>('team-roster-day')
    const first = day.players.find((p) => p.opponent) as { player_name: string; opponent: string }
    const today = {
      ...day, is_today: true, date: '2026-10-19', last_date: '2026-10-19',
      // One game is over, so the page shows tonight; the other has not started.
      players: day.players.map(p => (p.player_name === first.player_name ? { ...p, status: 'scheduled', stats: null } : p)),
    }
    await page.route(`${API_BASE_URL}/teams/1/roster-day*`, (route) => route.fulfill({ json: today }))
    const matchups = fixture<Array<Record<string, unknown>>>('matchups').map((m, i) => (i === 0 ? { ...m, player_name: first.player_name, opponent: first.opponent, is_home: false, game_date: today.date } : m))
    await page.route(`${API_BASE_URL}/matchups/today*`, (route) => route.fulfill({ json: matchups }))

    await page.goto('/team/1?tab=roster')
    await page.getByTestId('team-row').filter({ has: page.getByRole('link', { name: first.player_name, exact: true }) }).getByRole('cell').getByRole('button', { name: new RegExp(first.opponent) }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    // An away game, in the title and inside.
    await expect(page.getByRole('dialog').getByText(`@ ${first.opponent}`)).toHaveCount(2)
    await expect(page.getByRole('dialog').getByText(`vs ${first.opponent}`)).toHaveCount(0)
    await page.goBack()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page).toHaveURL(/\/team\/1$/)
  })
})
