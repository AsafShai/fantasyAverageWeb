import { readFileSync } from 'node:fs'
import type { Locator, Page } from '@playwright/test'
import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { fixture } from './support/mockApi'

// League Activity (FF_LEAGUE_ACTIVITY), against a trimmed copy of the real
// 2025-26 response: team 1 (ASAF) and team 8 (DOR) traded on Mar 17, and
// team 4's (CADE) Nov 13 trade starts a long chain of follow-up trades.

const MAR17 = 'cf9f5a50-f1d8-4eb9-b3b3-e4e29927f4b9'
const CADE_NOV13 = '51ab1606-8af1-4ddb-8e59-9c0f66963d3f'
const COLLINS = 3908845

// The activity fixture is served by DEFAULT_API (support/mockApi.ts).
test.beforeEach(async ({ page }) => {
  // Team 1 exists in the teams fixture, so it can be "my team".
  await page.addInitScript(() => localStorage.setItem('fw:myTeam.id', '1'))
})

const tableRow = (page: Page, cat: string) =>
  page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: cat, exact: true }) })

async function expectPackageLayout(first: Locator, second: Locator, stacked = false) {
  const [a, b] = await Promise.all([first.boundingBox(), second.boundingBox()])
  expect(a).not.toBeNull()
  expect(b).not.toBeNull()
  if (stacked) {
    expect(b!.y).toBeGreaterThan(a!.y)
  } else {
    expect(b!.y).toBe(a!.y)
    expect(b!.x).toBeGreaterThan(a!.x)
  }
}

test('Activity feed lists moves, highlights my team and filters by type', async ({ page }) => {
  const phone = isMobile(page)
  await page.goto(phone ? '/activity?ff=mobile' : '/activity')
  await expect(page.getByRole('heading', { level: 1, name: 'League Activity' })).toBeVisible()
  const { moves } = fixture<{ moves: { kind: string }[] }>('league-activity')
  const trades = moves.filter((m) => m.kind === 'trade').length
  await expect(page.getByText(new RegExp(`^${moves.length} moves · .* ${trades} trades$`))).toBeVisible()
  await expect(page.locator('li[data-mine]').first()).toBeVisible()
  const feed = page.getByRole('region', { name: 'Moves' })
  const swap = feed.getByRole('listitem')
    .filter({ has: page.getByRole('group', { name: 'Added', exact: true }) })
    .filter({ has: page.getByRole('group', { name: 'Released', exact: true }) }).first()
  const added = swap.getByRole('group', { name: 'Added', exact: true })
  const released = swap.getByRole('group', { name: 'Released', exact: true })
  await expect(added.locator('svg[aria-hidden="true"]')).toBeVisible()
  await expect(released.locator('svg[aria-hidden="true"]')).toBeVisible()
  await expectPackageLayout(added, released)

  if (phone) {
    await page.getByRole('button', { name: 'Type: All moves' }).click()
    await page.getByRole('option', { name: 'Trades' }).click()
  } else {
    await page.getByLabel('Type').selectOption('trade')
  }
  await expect(page.getByText(/^Added$/)).toHaveCount(0)
  const trade = feed.getByRole('listitem').filter({
    has: page.getByRole('link', { name: 'View trade' }).and(page.locator(`[href$="${MAR17}"]`)),
  })
  const sides = trade.getByRole('group', { name: /received/ })
  await expect(sides).toHaveCount(2)
  await expect(sides.nth(0).getByRole('link', { name: 'Bam Adebayo' })).toBeVisible()
  await expect(sides.nth(1).getByRole('link', { name: 'Evan Mobley' })).toBeVisible()
  await expectPackageLayout(sides.nth(0), sides.nth(1))
  if (phone) {
    await page.setViewportSize({ width: 320, height: 664 })
    await expectPackageLayout(sides.nth(0), sides.nth(1), true)
  }
  await expectNoHorizontalScroll(page)

  await trade.getByRole('link', { name: 'View trade' }).click()
  await expect(page).toHaveURL(new RegExp(`tab=trades&trade=${MAR17}$`))
  await expect(page.getByRole('heading', { name: 'ASAF ⇄ DOR' })).toBeVisible()
})

test('Trades: GP per side, leaving a player out, per-game and the open spot', async ({ page }) => {
  await page.goto(`/activity?tab=trades&trade=${MAR17}`)
  await expect(page.getByRole('heading', { name: 'ASAF ⇄ DOR' })).toBeVisible()

  const gp = tableRow(page, 'GP').locator('th, td')
  await expect(gp.nth(1)).toHaveText('18') // Adebayo 13 + Collins 5
  await expect(gp.nth(3)).toHaveText('12') // Mobley

  await page.locator(`#count-${MAR17}-${COLLINS}`).click()
  await expect(page.getByText('Your view: 1 change from the default. Only you see this.')).toBeVisible()
  await expect(gp.nth(1)).toHaveText('13')

  // Paul Reed filled DOR's open roster spot: shown, but only counted when ticked.
  await expect(page.locator(`#count-${MAR17}-open_spot`)).not.toBeChecked()
  await page.locator(`#count-${MAR17}-open_spot`).click()
  await expect(gp.nth(3)).toHaveText('13')

  await page.getByRole('button', { name: 'Per Game' }).first().click()
  await expect(tableRow(page, 'PTS').locator('th, td').nth(1)).toHaveText('20.5') // 266 / 13

  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(gp.nth(1)).toHaveText('18')
  await expectNoHorizontalScroll(page)
})

test('Trades: Share makes the trade report poster, with the viewer\'s Count choices', async ({ page }) => {
  await page.goto(`/activity?tab=trades&trade=${MAR17}`)
  await expect(page.getByRole('heading', { name: 'ASAF ⇄ DOR' })).toBeVisible()
  // Left out before sharing: the poster is the trade as this viewer counts it.
  await page.locator(`#count-${MAR17}-${COLLINS}`).click()

  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Share as image' })
  // Also when a player photo cannot be loaded: he gets his initials and the image is made again.
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({ timeout: 20_000 })
  await expect(dialog.getByRole('button', { name: 'Copy link' })).toBeVisible()
  await expectNoHorizontalScroll(page)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download PNG' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^trade-report-asaf-dor-.*\.png$/)
  const bytes = readFileSync((await download.path())!)
  expect(bytes.subarray(1, 4).toString()).toBe('PNG')
  // A poster like the Daily Recap: 1400px with a 12px margin each side, at 2x.
  expect(bytes.readUInt32BE(16)).toBe((1400 + 24) * 2)
})

test('Trades: picking a trade brings its detail into view', async ({ page }) => {
  await page.goto('/activity?tab=trades')
  await page.getByRole('button', { name: /ASAF received (My Team )?Bam Adebayo, John Collins/i }).click()
  const heading = page.getByRole('heading', { name: 'ASAF ⇄ DOR' })
  await expect(heading).toBeVisible()
  await expect(heading).toBeInViewport()
})

test('Trades: Most traded ranks players and opens their completed deals', async ({ page }) => {
  const phone = isMobile(page)
  await page.goto(`/activity?tab=trades${phone ? '&ff=mobile' : ''}`)
  const views = page.getByRole('navigation', { name: 'Trades views' })
  await expect(views.getByRole('link', { name: 'Trade history' })).toHaveAttribute('aria-current', 'page')
  await views.getByRole('link', { name: 'Most traded' }).click()
  await expect(page).toHaveURL(/view=most-traded/)
  const board = page.getByRole('region', { name: 'Most traded players' })
  const search = board.getByRole('searchbox', { name: 'Search traded players' })
  await search.fill('John Collins')
  const player = board.getByRole('link', { name: 'John Collins' })
  await expect(player).toBeVisible()
  if (phone) await page.setViewportSize({ width: 320, height: 664 })
  await board.getByRole('button', { name: /Show trades for John Collins/ }).click()
  const timeline = board.getByRole('list', { name: 'Trade history for John Collins' })
  const originalDeal = timeline.getByRole('link', { name: /View deal/ }).and(page.locator(`[href*="trade=${MAR17}"]`))
  await expect(originalDeal).toBeVisible()
  await expectNoHorizontalScroll(page)

  await originalDeal.click()
  await expect(page).not.toHaveURL(/view=most-traded/)
  await expect(page).toHaveURL(new RegExp(`trade=${MAR17}#trade-detail$`))
  await expect(page.getByRole('heading', { name: 'ASAF ⇄ DOR' })).toBeInViewport()
  await page.goBack()
  await expect(board).toBeVisible()
})

test('Trade tree: follow-up trades collapse and expand', async ({ page }) => {
  await page.goto(`/activity?tab=tree&trade=${CADE_NOV13}&team=4`)
  await expect(page.getByRole('heading', { name: /CADE ⇄ RRT · Nov 13/ })).toBeVisible()
  await expect(page.locator('dt', { hasText: 'Sent to RRT' }).locator('+ dd')).toHaveText('Jerami Grant, Norman Powell')
  await expect(page.locator('dt', { hasText: 'Got from RRT' }).locator('+ dd')).toHaveText('Nikola Vucevic')
  // A big tree opens one level of follow-ups: DeRozan (what Vucevic was flipped
  // for) shows; McCollum, a trade further down, starts folded.
  await expect(page.getByText('DeMar DeRozan')).toBeVisible()
  await expect(page.getByText('CJ McCollum')).toBeHidden()
  await expect(page.getByText(/CADE got back 2 players \(\d+ in this branch, hidden\)/).first()).toBeVisible()

  await page.getByRole('button', { name: 'Expand trade to AMI on Dec 5' }).click()
  await expect(page.getByText('CJ McCollum')).toBeVisible()
  await page.getByRole('button', { name: 'Collapse trade to AMI on Dec 5' }).click()
  await expect(page.getByText('CJ McCollum')).toBeHidden()

  await page.getByRole('button', { name: 'Collapse all' }).click()
  await expect(page.getByText('DeMar DeRozan')).toBeHidden()
  await page.getByRole('button', { name: 'Expand all' }).click()
  // Fully open, DeRozan shows twice: CADE got him back in a later trade.
  await expect(page.getByText('DeMar DeRozan').first()).toBeVisible()
  await expect(page.getByText('CJ McCollum').first()).toBeVisible()
  await expectNoHorizontalScroll(page)
})

test('Pickups: cards on phones, a table on desktop', async ({ page }) => {
  await page.goto('/activity?tab=pickups')
  await expect(page.getByRole('heading', { name: 'Pickups' })).toBeVisible()
  await expect(page.getByText('6 players')).toBeVisible()
  if (isMobile(page)) {
    await expect(page.getByRole('list', { name: 'Pickups' }).getByRole('listitem').first()).toContainText(/Reed Sheppard.*#40/)
    await expect(page.getByRole('table')).toBeHidden()
    await page.getByLabel('Sort by').selectOption('Games played')
  } else {
    await expect(page.getByRole('row', { name: /Reed Sheppard/ })).toContainText('73')
    await expect(page.getByRole('list', { name: 'Pickups' })).toBeHidden()
  }
  await page.getByRole('button', { name: 'Traded 0' }).click()
  await expect(page.getByRole('heading', { name: 'No pickups match' })).toBeVisible()
  await expectNoHorizontalScroll(page)
})

test('Today shows the latest moves and links to the full page', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Latest moves' })).toBeVisible()
  await page.getByRole('link', { name: 'All activity →' }).click()
  await expect(page).toHaveURL(/\/activity$/)
  await expect(page.getByRole('heading', { level: 1, name: 'League Activity' })).toBeVisible()
})

test('Activity is in the League menu', async ({ page }) => {
  await page.goto('/')
  if (isMobile(page)) {
    await page.getByRole('button', { name: 'Toggle navigation menu' }).tap()
    await page.getByRole('button', { name: /League/ }).tap()
    await page.getByRole('link', { name: /Activity/ }).tap()
  } else {
    // Groups open on hover (hover then click would toggle the menu shut).
    await page.getByRole('navigation').getByRole('button', { name: /League/ }).hover()
    await page.getByRole('menuitem', { name: /Activity/ }).click()
  }
  await expect(page).toHaveURL(/\/activity$/)
  await expect(page.getByRole('heading', { level: 1, name: 'League Activity' })).toBeVisible()
})
