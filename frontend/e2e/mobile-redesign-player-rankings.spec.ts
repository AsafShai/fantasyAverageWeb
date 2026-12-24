import type { Page } from '@playwright/test'
import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { fixture, mockApi } from './support/mockApi'
import type { PaginatedPlayers } from '../src/types/api'

// Step 4 of the mobile redesign: Player Rankings on a phone (search + Filters
// sheet, calc/display mode, period chips, weight sliders, pinned-name table).

async function enableLocks(page: Page) {
  const settings = page.getByRole('button', { name: 'Locks', exact: true })
  await settings.click()
  await page.getByRole('switch', { name: 'Show locks', exact: true }).click()
  await settings.click()
}

test('desktop: Player Rankings keeps today\'s layout with the flag on', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await page.goto('/player-rankings?ff=mobile')
  await expect(page.getByRole('heading', { name: 'Player Rankings' })).toBeVisible()
  await expect(page.locator('.mr-pr')).toHaveCount(0)
  await expect(page.getByText('Fantasy team', { exact: true })).toBeVisible()
})

test('lock settings open without moving the page and dismiss with Escape or an outside tap', async ({ page }) => {
  if (isMobile(page)) await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/player-rankings?ff=mobile')
  const trigger = page.getByRole('button', { name: 'Locks', exact: true })
  const settings = page.getByRole('group', { name: 'Lock settings', exact: true })
  const columns = page.getByText('Columns', { exact: true })
  await expect(columns).toBeVisible()
  const before = (await columns.boundingBox())!.y
  await trigger.press('Enter')
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(settings).toBeVisible()
  expect((await columns.boundingBox())!.y).toBe(before)
  await expectNoHorizontalScroll(page)

  await page.keyboard.press('Tab')
  const showLocks = settings.getByRole('switch', { name: 'Show locks' })
  await expect(showLocks).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(settings).toBeHidden()

  await trigger.click()
  await expect(settings).toBeVisible()
  await page.getByRole('heading', { name: 'Player Rankings' }).click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(settings).toBeHidden()
})

test('locks are opt-in and can respect filters without losing the shortlist', async ({ page }) => {
  await page.goto('/player-rankings?ff=mobile')
  const table = page.getByRole('table')
  const settings = page.getByRole('button', { name: 'Locks', exact: true })
  const enable = page.getByRole('switch', { name: 'Show locks', exact: true })
  const always = page.getByRole('switch', { name: 'Always show locked players' })
  const search = page.getByRole('searchbox', { name: 'Search players' })
  const only = page.getByRole('button', { name: 'Locked only' })
  const lock = table.getByRole('button', { name: 'Lock Bench Guy' })
  await expect(table.getByText('Bench Guy')).toBeVisible()
  await expect(lock).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Player locks' })).toHaveCount(0)

  await settings.click()
  await expect(enable).not.toBeChecked()
  await expect(always).toHaveCount(0)
  await enable.click()
  await expect(always).toBeChecked()
  await always.click()
  await expect(always).not.toBeChecked()
  await settings.click()
  await lock.click()
  await expect(lock).toHaveAttribute('aria-pressed', 'true')

  await search.fill('alpha')
  await expect(table.getByText('Alpha Star')).toBeVisible()
  await expect(lock).toHaveCount(0)
  await only.click()
  await expect(lock).toHaveAttribute('aria-pressed', 'true')
  await expect(table.getByText('Alpha Star')).toHaveCount(0)

  await page.reload()
  await search.fill('alpha')
  await expect(lock).toHaveCount(0)
  await settings.click()
  await expect(enable).toBeChecked()
  await expect(always).not.toBeChecked()
  await always.click()
  await expect(lock).toHaveAttribute('aria-pressed', 'true')
  await enable.click()
  await expect(always).toHaveCount(0)
  await expect(only).toHaveCount(0)
  await expect(table.getByText('Bench Guy')).toHaveCount(0)

  await page.reload()
  await settings.click()
  await expect(enable).not.toBeChecked()
  await expect(lock).toHaveCount(0)
  await enable.click()
  await expect(always).toBeChecked()
  await expect(lock).toHaveAttribute('aria-pressed', 'true')
  await expectNoHorizontalScroll(page)
})

test('locked players stay in the sorted results outside Top 50 and survive a reload', async ({ page }) => {
  const data = fixture<PaginatedPlayers>('players')
  const [alpha, bench] = data.players
  const players = [
    ...Array.from({ length: 50 }, (_, i) => ({ ...alpha, player_name: `Ranked Player ${i + 1}`, player_id: 100 + i })),
    { ...bench, player_id: 12 },
  ]
  await mockApi(page, { '/players/': { ...data, players, total_count: players.length } })
  await page.goto('/player-rankings?ff=mobile')
  await enableLocks(page)
  const table = page.getByRole('table')
  const lock = table.getByRole('button', { name: 'Lock Bench Guy', exact: true })
  await lock.click()
  await expect(lock).toHaveAttribute('aria-pressed', 'true')
  await expect(page).not.toHaveURL(/[?&]player=/)
  await expect(page.getByRole('status').filter({ hasText: '1 locked' })).toBeVisible()

  if (isMobile(page)) {
    await page.getByRole('button', { name: /^Filters/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Filters' })
    await sheet.getByRole('button', { name: 'Top 50' }).click()
    await sheet.getByRole('button', { name: 'Show results' }).click()
  } else {
    await page.getByRole('button', { name: 'Top 50' }).click()
  }
  const rows = table.locator('tbody tr')
  await expect(rows).toHaveCount(51)
  await expect(rows.last()).toContainText('Bench Guy')
  await expect(rows.last()).not.toContainText('Outside filters')
  await expect(lock).toHaveAttribute('aria-pressed', 'true')
  await expectNoHorizontalScroll(page)

  const rankSort = table.getByRole('columnheader', { name: 'Rank', exact: true }).getByRole('button')
  await rankSort.click()
  await rankSort.click()
  await expect(rows.first()).toContainText('Bench Guy')

  await page.reload()
  await expect(lock).toHaveAttribute('aria-pressed', 'true')
  const lockedOnly = page.getByRole('button', { name: 'Locked only' })
  await lockedOnly.click()
  await expect(lockedOnly).toHaveAttribute('aria-pressed', 'true')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Bench Guy')
  await lock.click()
  await expect(lockedOnly).toHaveCount(0)
  await expect(rows).toHaveCount(51)
  await lock.click()
  await expect(lockedOnly).toHaveAttribute('aria-pressed', 'false')
  await expect(rows).toHaveCount(51)
})

test('clearing locks restores filtered results and hides the empty count', async ({ page }) => {
  await page.goto('/player-rankings?ff=mobile')
  await enableLocks(page)
  const table = page.getByRole('table')
  const controls = page.getByRole('group', { name: 'Player locks' })
  const clear = controls.getByRole('button', { name: 'Clear locks' })
  const only = controls.getByRole('button', { name: 'Locked only' })
  const alphaLock = table.getByRole('button', { name: 'Lock Alpha Star' })
  const benchLock = table.getByRole('button', { name: 'Lock Bench Guy' })
  await expect(alphaLock).toBeVisible()
  await expect(controls.getByText('0 locked', { exact: true })).toHaveCount(0)
  await expect(only).toHaveCount(0)
  await expect(clear).toHaveCount(0)

  await alphaLock.click()
  await benchLock.click()
  await page.getByRole('searchbox', { name: 'Search players' }).fill('alpha')
  await only.click()
  await expect(controls.getByText('2 locked', { exact: true })).toBeVisible()
  await expect(benchLock).toBeVisible()
  await expectNoHorizontalScroll(page)

  await clear.press('Enter')
  await expect(controls.getByText('Locked players stay visible across filters.')).toBeFocused()
  await expect(only).toHaveCount(0)
  await expect(alphaLock).toHaveAttribute('aria-pressed', 'false')
  await expect(benchLock).toHaveCount(0)
  await expect(clear).toHaveCount(0)
  await expect(controls.getByText('0 locked', { exact: true })).toHaveCount(0)
  await page.reload()
  await expect(alphaLock).toHaveAttribute('aria-pressed', 'false')
  await expect(benchLock).toHaveAttribute('aria-pressed', 'false')
})

test('the Locks column option hides row controls without removing saved locks', async ({ page }) => {
  await page.goto('/player-rankings?ff=mobile')
  await enableLocks(page)
  const table = page.getByRole('table')
  const lock = table.getByRole('button', { name: 'Lock Bench Guy' })
  await lock.click()

  const columns = page.getByText('Columns', { exact: true })
  const locksChip = page.getByRole('group', { name: 'Player', exact: true }).getByRole('button', { name: 'Locks', exact: true })
  await columns.click()
  await expect(locksChip).toHaveAttribute('aria-pressed', 'true')
  await locksChip.click()
  await expect(locksChip).toHaveAttribute('aria-pressed', 'false')
  await expect(table.getByRole('button', { name: /^Lock / })).toHaveCount(0)

  await page.reload()
  const search = page.getByRole('searchbox', { name: 'Search players' })
  await search.fill('alpha')
  await expect(table.getByText('Bench Guy')).toBeVisible()
  await expect(lock).toHaveCount(0)
  await page.getByRole('button', { name: 'Locked only' }).click()
  await expect(table.getByText('Alpha Star')).toHaveCount(0)

  await columns.click()
  await expect(locksChip).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Show all columns' }).click()
  await expect(lock).toHaveAttribute('aria-pressed', 'true')
})

test.describe('phone Player Rankings', () => {
  test.skip(({ page }) => !isMobile(page), 'phone only')

  test('search sits between the ranking settings and Columns, with Filters still at the top', async ({ page }) => {
    await page.goto('/player-rankings?ff=mobile')
    const search = page.getByRole('searchbox', { name: 'Search players' })
    const table = page.getByRole('table', { name: 'Player rankings' })
    await expect(table).toBeVisible()
    const [title, filters, weights, input, columns] = await Promise.all([
      page.getByRole('heading', { name: 'Player Rankings' }).boundingBox(),
      page.getByRole('button', { name: 'Filters', exact: true }).boundingBox(),
      page.getByText('Category weights', { exact: true }).boundingBox(),
      search.boundingBox(),
      page.getByText('Columns', { exact: true }).boundingBox(),
    ])
    expect(filters!.x).toBeGreaterThan(title!.x + title!.width)
    expect(Math.abs(filters!.y + filters!.height / 2 - (title!.y + title!.height / 2))).toBeLessThan(1)
    expect(filters!.height).toBeGreaterThanOrEqual(44)
    expect(filters!.y).toBeLessThan(weights!.y)
    expect(weights!.y).toBeLessThan(input!.y)
    expect(input!.y + input!.height).toBeLessThan(columns!.y)

    await search.fill('bench')
    await expect(table.getByText('Bench Guy')).toBeVisible()
    await expect(table.getByText('Alpha Star')).toHaveCount(0)
    await expect(page.getByText(/1 player found/)).toBeVisible()
  })

  test('filters live in a sheet that browser back closes; table fits the phone', async ({ page }) => {
    await page.goto('/player-rankings?ff=mobile')
    await expect(page.locator('.mr-pr')).toBeVisible()
    await expect(page.getByRole('table', { name: 'Player rankings' })).toBeVisible()
    await expectNoHorizontalScroll(page)

    await page.getByRole('button', { name: /^Filters/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Filters' })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('button', { name: 'Top 50' }).click()
    await page.goBack()
    await expect(sheet).toHaveCount(0)
    await expect(page).toHaveURL(/\/player-rankings$/)
    const filters = page.getByRole('button', { name: 'Filters (1 active)', exact: true })
    const chips = page.getByRole('group', { name: 'Active filters' })
    await expect(chips.getByRole('button', { name: 'Remove filter Top 50' })).toBeVisible()
    const [filterBounds, chipBounds] = await Promise.all([filters.boundingBox(), chips.boundingBox()])
    expect(chipBounds!.y).toBeGreaterThanOrEqual(filterBounds!.y + filterBounds!.height)
    await expectNoHorizontalScroll(page)
  })

  test('position filter picks several positions; each chip clears just its position', async ({ page }) => {
    await page.goto('/player-rankings?ff=mobile')
    await expect(page.getByRole('table', { name: 'Player rankings' })).toBeVisible()
    await page.getByRole('button', { name: /^Filters/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Filters' })
    const group = sheet.getByRole('group', { name: 'Position' })
    await group.getByRole('button', { name: 'PG', exact: true }).click()
    await group.getByRole('button', { name: 'C', exact: true }).click()
    await expect(group.getByRole('button', { name: 'PG', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(group.getByRole('button', { name: 'C', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.goBack()
    await page.getByRole('button', { name: 'Remove filter PG' }).click()
    await expect(page.getByRole('button', { name: 'Remove filter PG' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Remove filter C' })).toBeVisible()
  })
})
