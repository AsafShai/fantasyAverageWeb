import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { API_BASE_URL, fixture } from './support/mockApi'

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
    const matchups = fixture<Array<Record<string, unknown>>>('matchups').map((m, i) => (i === 0 ? { ...m, player_name: first.player_name, opponent: first.opponent, game_date: today.date } : m))
    await page.route(`${API_BASE_URL}/matchups/today*`, (route) => route.fulfill({ json: matchups }))

    await page.goto('/team/1?tab=roster')
    await page.getByTestId('team-row').filter({ has: page.getByRole('link', { name: first.player_name, exact: true }) }).getByRole('button', { name: new RegExp(first.opponent) }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.goBack()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page).toHaveURL(/\/team\/1$/)
  })
})
