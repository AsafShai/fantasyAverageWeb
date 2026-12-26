import type { Page } from '@playwright/test'
import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { API_BASE_URL, fixture } from './support/mockApi'

// Step 3 of the mobile redesign: the player sheet, opened from any player
// name on a phone (?player=<id>), closed by browser back.

type Fx = { players: Array<Record<string, unknown>> }

function withIds() {
  const data = fixture<Fx>('players')
  data.players = data.players.map((p, i) => ({
    ...p,
    player_id: 100 + i,
    stats: { ...(p.stats as object), usg_pct: i === 0 ? 24.7 : null },
    ...(p.status === 'ONTEAM' ? { fantasy_team_name: 'Alpha Team' } : {}),
  }))
  return data
}

async function mockPlayerApis(page: Page) {
  const players = withIds()
  const periods: string[] = []
  // Registered after the default mocks, so these win.
  await page.route(`${API_BASE_URL}/**`, async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/^\/api/, '')
    if (path === '/players' || path === '/players/') {
      const period = url.searchParams.get('time_period') ?? 'season'
      periods.push([period, url.searchParams.get('start'), url.searchParams.get('end')].filter(Boolean).join(' '))
      if (period === 'season') return route.fulfill({ json: players })
      // In any window Alpha Star played 2 games for 40 pts.
      const windowed = players.players.map((p) =>
        p.player_id === 100
          ? { ...p, stats: { ...(p.stats as object), pts: 40, gp: 2, fgm: 16, fga: 32, ftm: 8, fta: 10, minutes: 64, usg_pct: 19.8 } }
          : p,
      )
      return route.fulfill({ json: { ...players, players: windowed } })
    }
    if (path === '/teams/1/players')
      return route.fulfill({ json: { team_id: 1, last_updated: '', players: players.players.filter((p) => p.team_id === 1).map((p) => ({ ...p, lineup_slot: 'PG' })) } })
    return route.fallback()
  })
  return { periods }
}

test('desktop: player names still go to the profile page', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await mockPlayerApis(page)
  await page.goto('/players?ff=mobile')
  await expect(page.getByRole('link', { name: 'Alpha Star' }).first()).toHaveAttribute('href', '/player/100')
})

test.describe('phone player sheet', () => {
  test.skip(({ page }) => !isMobile(page), 'phone only')

  test('weights from Settings are marked, and closing the note leaves the sheet open', async ({ page }) => {
    await mockPlayerApis(page)
    await page.addInitScript(() => localStorage.setItem('fw:playerRankings.weights', JSON.stringify({ PTS: 0 })))
    await page.goto('/players?player=100&ff=mobile')
    const sheet = page.getByRole('dialog', { name: 'Alpha Star' })
    await sheet.getByRole('button', { name: 'Uses your category weights' }).click()
    const note = page.getByRole('tooltip')
    await expect(note).toContainText('PTS punt')
    await note.getByRole('button', { name: 'Close' }).click()
    await expect(note).toHaveCount(0)
    await expect(sheet).toBeVisible()
  })

  test('a name opens the sheet over the page; back closes it first', async ({ page }) => {
    await mockPlayerApis(page)
    await page.goto('/teams?ff=mobile')
    await page.goto('/players')
    await page.getByRole('link', { name: 'Alpha Star' }).first().click()
    await expect(page).toHaveURL(/\/players\?player=100$/)

    const sheet = page.getByRole('dialog', { name: 'Alpha Star' })
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText('LAL · PG/SG · PG · 10 GP')
    await expect(sheet.getByRole('link', { name: 'Alpha Team' })).toBeVisible()
    await expect(sheet.getByText('SEASON · PER GAME')).toBeVisible()
    const summary = sheet.getByLabel('Fantasy value')
    await expect(summary.getByRole('term')).toHaveText(['Rank', 'Z-score', 'MPG', 'USG%'])
    await expect(summary.getByText('24.7%')).toBeVisible()
    await expect(summary).not.toContainText(/#\d+ (PG|SG)/)
    const stats = sheet.getByRole('list', { name: 'Per game' })
    await expect(stats.getByRole('listitem')).toHaveCount(8)
    for (const k of ['PTS', 'REB', 'AST', 'STL', 'BLK', '3PM', 'FG%', 'FT%']) {
      await expect(stats.getByText(k, { exact: true })).toBeVisible()
    }
    const tile = (label: string) => stats.getByRole('listitem').filter({ has: page.getByText(label, { exact: true }) })
    await expect(tile('FG%').getByText('10.0/20.0')).toBeVisible()
    await expect(tile('FT%').getByText('4.0/5.0')).toBeVisible()
    await expect(tile('PTS').getByText('+1.00', { exact: false })).toBeVisible()
    const neutral = await summary.evaluate(el => getComputedStyle(el).backgroundColor)
    await expect(tile('PTS')).not.toHaveCSS('background-color', neutral)
    await expect(tile('REB')).toHaveCSS('background-color', neutral)
    const reach = await tile('PTS').locator('.mr-ps-z-fill').evaluate(el => {
      const fill = el.getBoundingClientRect()
      const track = el.parentElement!.getBoundingClientRect()
      return { start: (fill.left - track.left) / track.width, width: fill.width / track.width }
    })
    expect(reach.start).toBeCloseTo(0.5)
    expect(reach.width).toBeCloseTo(0.2) // +1.00 fills 40% of the positive half.
    await expect(sheet.getByRole('region', { name: 'Next game projection' })).toHaveCount(0)
    await expectNoHorizontalScroll(page)

    await page.goBack()
    await expect(sheet).toHaveCount(0)
    await expect(page).toHaveURL(/\/players$/)
    await page.goBack()
    await expect(page).toHaveURL(/\/teams$/)
  })

  test('shared link opens the sheet; Full profile replaces it, back returns to the page', async ({ page }) => {
    await mockPlayerApis(page)
    await page.goto('/teams?ff=mobile')
    await page.goto('/players?player=100')
    const sheet = page.getByRole('dialog', { name: 'Alpha Star' })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('button', { name: 'Full profile' }).click()
    await expect(page).toHaveURL(/\/player\/100$/)
    await page.goBack()
    await expect(page).toHaveURL(/\/teams$/)
  })

  test('scrim tap closes the sheet and drops ?player=', async ({ page }) => {
    await mockPlayerApis(page)
    await page.goto('/players?ff=mobile')
    await page.getByRole('link', { name: 'Alpha Star' }).first().click()
    await expect(page.getByRole('dialog', { name: 'Alpha Star' })).toBeVisible()
    await page.mouse.click(195, 60)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page).toHaveURL(/\/players$/)
  })

  test('a player search result opens the sheet over the current page', async ({ page }) => {
    await mockPlayerApis(page)
    await page.goto('/teams?ff=mobile')
    await page.getByRole('banner').getByRole('button', { name: 'Search' }).click()
    await page.getByRole('dialog', { name: 'Search' }).getByRole('combobox').fill('Alpha')
    await page.getByRole('dialog', { name: 'Search' }).getByText('Alpha Star').click()
    await expect(page).toHaveURL(/\/teams\?player=100$/)
    await expect(page.getByRole('dialog', { name: 'Alpha Star' })).toBeVisible()
    await page.goBack()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page).toHaveURL(/\/teams$/)
  })

  test('short screens: the sheet scrolls inside and its buttons stay on screen', async ({ page }) => {
    await mockPlayerApis(page)
    await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
    await page.goto('/players?ff=mobile')
    for (const [width, height] of [[341, 605], [320, 568], [390, 480]]) {
      await page.setViewportSize({ width, height })
      await page.goto('/players?player=100')
      const sheet = page.getByRole('dialog', { name: 'Alpha Star' })
      const stats = sheet.getByRole('list', { name: 'Per game' })
      await expect(stats).toBeVisible()
      const summary = sheet.getByLabel('Fantasy value')
      const summaryBox = (await summary.boundingBox())!
      const metrics = await summary.evaluate(el => [...el.children].map(cell => {
        const { x, y, width } = cell.getBoundingClientRect()
        return { x, y, width, fits: cell.scrollWidth <= cell.clientWidth }
      }))
      const tiles = await stats.getByRole('listitem').evaluateAll(elements => elements.map(el => ({
        y: el.getBoundingClientRect().y,
        fits: el.scrollWidth <= el.clientWidth,
      })))
      expect(summaryBox.y + summaryBox.height).toBeLessThan(tiles[0].y)
      expect(metrics).toHaveLength(4)
      expect(new Set(metrics.map(({ y }) => y)).size).toBe(1)
      expect(new Set(metrics.map(({ x }) => x)).size).toBe(4)
      for (const metric of metrics) expect(metric.width).toBeCloseTo(summaryBox.width / 4, 1)
      expect(metrics.every(({ fits }) => fits)).toBe(true)
      const tileRows = [...new Set(tiles.map(({ y }) => y))]
      expect(tileRows.map(y => tiles.filter(tile => tile.y === y).length)).toEqual([4, 4])
      expect(tiles.every(({ fits }) => fits)).toBe(true)
      for (const name of ['Full profile', 'Trade Analyzer']) {
        const box = (await sheet.getByRole('button', { name }).boundingBox())!
        expect(box.y + box.height, `${name} at ${width}x${height}`).toBeLessThanOrEqual(height)
      }
      await expectNoHorizontalScroll(page)
    }
  })

  test('period chips and a custom range switch the per-game grid', async ({ page }) => {
    const { periods } = await mockPlayerApis(page)
    await page.goto('/players?ff=mobile')
    await page.goto('/players?player=100')
    const sheet = page.getByRole('dialog', { name: 'Alpha Star' })
    await expect(sheet.getByText('SEASON · PER GAME')).toBeVisible()
    const summary = sheet.getByLabel('Fantasy value')
    await expect(summary.getByText('#1', { exact: true })).toBeVisible()

    await sheet.getByRole('button', { name: /Last 15 Days/ }).click()
    await expect(sheet.getByText('LAST 15 DAYS · PER GAME · 2 GP')).toBeVisible()
    await expect(summary.getByText('#1', { exact: true })).toBeVisible()
    const stats = sheet.getByRole('list', { name: 'Per game' })
    const points = stats.getByRole('listitem').filter({ has: page.getByText('PTS', { exact: true }) })
    await expect(points.getByText('20.0', { exact: true })).toBeVisible()
    await expect(stats.getByText('8.0/16.0')).toBeVisible()
    await expect(summary.getByText('32.0')).toBeVisible()
    await expect(summary.getByText('19.8%')).toBeVisible()
    expect(periods).toContain('last_15')

    await sheet.getByRole('button', { name: /Custom/ }).click()
    await sheet.getByLabel('Start date').fill('2026-10-10')
    await sheet.getByLabel('End date').fill('2026-10-18')
    await sheet.getByRole('button', { name: 'Apply' }).click()
    await expect(sheet.getByText('OCT 10 – OCT 18 · PER GAME · 2 GP')).toBeVisible()
    expect(periods).toContain('custom 2026-10-10 2026-10-18')

    await sheet.getByRole('button', { name: 'Clear custom range' }).click()
    await expect(sheet.getByText('LAST 15 DAYS · PER GAME · 2 GP')).toBeVisible()
    // back from the sheet still returns to the page under it
    await page.goBack()
    await expect(sheet).toHaveCount(0)
  })

  test('Trade Analyzer opens with the player already in the trade', async ({ page }) => {
    await mockPlayerApis(page)
    await page.goto('/players?ff=mobile')
    await page.goto('/players?player=100')
    await page.getByRole('dialog', { name: 'Alpha Star' }).getByRole('button', { name: 'Trade Analyzer' }).click()
    await expect(page).toHaveURL(/\/trade$/)
    // Picked on his team's side (no My Team set). Visible text only, so a
    // closed <select> listing him does not count.
    await expect(page.getByRole('main').getByText('Alpha Star', { exact: true }).filter({ visible: true }).first()).toBeVisible()
  })
})
