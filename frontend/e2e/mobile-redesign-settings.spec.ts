import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'

// Phone settings: the ⚙ in the header opens Settings, where the tab bar is
// edited live (pages and shortcuts) and my team is chosen.

test.describe('phone settings', () => {
  test.skip(({ page }) => !isMobile(page), 'phone only')

  test.beforeEach(async ({ page }) => {
    await page.goto('/?ff=mobile')
    await expect(page.locator('.mr-shell')).toBeVisible()
  })

  const shot = async (page: import('@playwright/test').Page, name: string, fullPage = false) => {
    if (process.env.MR_SHOTS) {
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${process.env.MR_SHOTS}/${name}.png`, fullPage })
    }
  }

  test('the gear opens Settings, with the category weights in it', async ({ page }) => {
    await shot(page, '1-home-with-gear')
    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(page).toHaveURL(/\/settings$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
    const weights = page.getByRole('button', { name: /^Category weights/ })
    await expect(weights).toHaveAttribute('aria-expanded', 'true')
    await expectNoHorizontalScroll(page)
    // Folded once, it stays folded.
    await weights.click()
    await expect(page.getByRole('slider')).toHaveCount(0)
    await page.reload()
    await expect(weights).toHaveAttribute('aria-expanded', 'false')
    await shot(page, '2-settings')
  })

  test('edit the bar: remove Home, add shortcuts, pick my team, and it lasts', async ({ page }) => {
    await page.getByRole('link', { name: 'Settings' }).click()
    const tabbar = page.getByRole('navigation', { name: 'Main' })

    await page.getByRole('button', { name: 'Remove Home' }).click()
    await expect(tabbar.getByRole('link', { name: 'Home' })).toHaveCount(0)

    await page.getByRole('button', { name: 'Remove Player Ranks' }).click()
    await page.getByRole('button', { name: 'Add My Team' }).scrollIntoViewIfNeeded()
    await shot(page, '3-add-shortcuts')
    await page.getByRole('button', { name: 'Add My Team' }).click()
    await page.getByRole('button', { name: 'Add Box Scores' }).click()
    await page.getByRole('button', { name: 'Remove Trade' }).click()
    await page.getByRole('button', { name: 'Add Search' }).click()
    await expect(tabbar.getByRole('link')).toHaveCount(4)
    await expect(tabbar.getByRole('button', { name: 'Search' })).toBeVisible()
    await expect(page.getByRole('status')).toContainText('bar is full')
    await expectNoHorizontalScroll(page)

    // My Team with no team chosen has a dot and leads back here
    await expect(tabbar.locator('.mr-tab-dot')).toHaveCount(1)
    await page.getByRole('combobox', { name: 'My team' }).selectOption({ index: 1 })
    await expect(tabbar.locator('.mr-tab-dot')).toHaveCount(0)
    await page.evaluate(() => window.scrollTo(0, 0))
    await shot(page, '4-settings-customized')

    await tabbar.getByRole('link', { name: 'My Team' }).click()
    await expect(page).toHaveURL(/\/team\/\d+$/)
    await expect(tabbar.getByRole('link', { name: 'My Team' })).toHaveAttribute('aria-current', 'page')
    await shot(page, '5-my-team-tab')

    await tabbar.getByRole('link', { name: 'Box Scores' }).click()
    await expect(page).toHaveURL(/\/box-scores$/)
    await expect(tabbar.getByRole('link', { name: 'Box Scores' })).toHaveAttribute('aria-current', 'page')

    await tabbar.getByRole('button', { name: 'Search' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')

    await page.reload()
    await expect(tabbar.getByRole('link', { name: 'Box Scores' })).toBeVisible()
    await expect(tabbar.getByRole('link', { name: 'Home' })).toHaveCount(0)
  })

  test('the first page can be one that is not in the tab bar', async ({ page }) => {
    await page.getByRole('link', { name: 'Settings' }).click()
    await page.getByRole('combobox', { name: 'First page' }).selectOption('injuries')
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Injuries' })).toHaveCount(0)
    await page.evaluate(() => sessionStorage.removeItem('fw:startPage.opened'))
    await page.goto('/?ff=mobile')
    await expect(page).toHaveURL(/\/injuries/)
    await expect(page.getByRole('heading', { level: 1, name: /Injur/ })).toBeVisible()
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click()
    await expect(page).toHaveURL(/\/(\?ff=mobile)?$/)
  })

  test('labels off gives a shorter icon-only bar; reset restores today\'s tabs', async ({ page }) => {
    await page.getByRole('link', { name: 'Settings' }).click()
    const tabbar = page.getByRole('navigation', { name: 'Main' })
    const before = (await tabbar.boundingBox())!.height
    await page.getByRole('switch', { name: 'Show tab labels' }).click({ force: true })
    await expect(tabbar.locator('.mr-tab-label')).toHaveCount(0)
    expect((await tabbar.boundingBox())!.height).toBeLessThan(before)
    await shot(page, '6-labels-off')
    await page.getByRole('button', { name: 'Reset' }).click()
    await expect(tabbar.getByRole('link')).toHaveCount(5)
    await expect(tabbar.locator('.mr-tab-label')).toHaveCount(5)
  })
})

test('desktop: the gear in the header opens Settings, with my team and the category weights', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await page.goto('/')
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page).toHaveURL(/\/$/)
  const sidebar = page.getByRole('dialog', { name: 'Settings' })
  await expect(sidebar).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  await expect(sidebar.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expect(sidebar.getByRole('combobox', { name: 'First page' })).toHaveValue('home')
  const sidebarBox = (await sidebar.boundingBox())!
  const pageWidth = page.viewportSize()!.width
  expect(sidebarBox.width / pageWidth).toBeGreaterThan(0.2)
  expect(sidebarBox.width / pageWidth).toBeLessThan(0.26)
  await expect(page.getByRole('slider', { name: /weight$/ })).toHaveCount(8)
  // Long enough to set a tenth with the mouse.
  const lengths = await page.getByRole('slider', { name: /weight$/ }).evaluateAll(all => all.map(slider => slider.getBoundingClientRect().width))
  expect(Math.min(...lengths)).toBeGreaterThan(80)
  // The same choice as the header's: either one moves the other.
  const here = sidebar.getByRole('combobox', { name: 'My team' })
  const header = page.getByRole('navigation').getByRole('combobox', { name: 'My team' })
  await here.selectOption({ label: 'Second Team' })
  await expect(header).toHaveValue(await here.inputValue())
  await expect(page.getByRole('link', { name: 'Go to my team' })).toHaveAttribute('href', `/team/${await here.inputValue()}`)
  await header.selectOption({ index: 0 })
  await expect(here).toHaveValue('')
  await expectNoHorizontalScroll(page)

  // The header stays stuck at the top while the page behind the panel scrolls.
  await page.evaluate(() => window.scrollTo(0, 600))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  expect((await page.getByRole('navigation', { name: 'Main' }).boundingBox())!.y).toBe(0)

  // A click on the page behind the panel closes it.
  const panel = (await sidebar.boundingBox())!
  await page.mouse.click(Math.max(8, panel.x - 24), panel.y + 40)
  await expect(sidebar).toHaveCount(0)
})

test('desktop: opening the site uses the first page chosen in Settings', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await page.goto('/')
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('dialog', { name: 'Settings' }).getByRole('combobox', { name: 'First page' }).selectOption('injuries')
  await page.evaluate(() => sessionStorage.removeItem('fw:startPage.opened'))
  await page.goto('/')
  await expect(page).toHaveURL(/\/injuries$/)
  await expect(page.getByRole('heading', { level: 1, name: /Injur/ })).toBeVisible()
})

test('Player Rankings keeps its weights to itself until they are saved to global', async ({ page }) => {
  const flag = isMobile(page) ? '?ff=mobile' : ''
  await page.goto(`/player-rankings${flag}`)
  const card = page.getByRole('region', { name: 'Category weights' })
  const head = card.getByRole('button', { name: /^Category weights/ })
  await expect(head).toContainText('Global')
  if (await head.getAttribute('aria-expanded') === 'false') await head.click()
  await card.locator('div').filter({ has: page.getByRole('slider', { name: 'PTS weight' }) }).last().getByRole('button', { name: /punt/i }).click()
  await expect(head).toContainText('Only here')

  const globalPts = () => page.evaluate(() => JSON.parse(localStorage.getItem('fw:playerRankings.weights') ?? '{}').PTS)
  expect(await globalPts()).toBe(1)
  // Still there on the next visit, still only here.
  await page.reload()
  await expect(head).toContainText('Only here')
  await expect(head).toContainText('PTS punt')

  await card.getByRole('button', { name: 'Save to global' }).click()
  await expect(head).toContainText('Global')
  expect(await globalPts()).toBe(0)
  await card.getByRole('button', { name: 'Undo' }).click()
  await expect(head).toContainText('Only here')
  expect(await globalPts()).toBe(1)
  await card.getByRole('button', { name: 'Back to global' }).click()
  await expect(head).toContainText('Global')
  await expect(head).toContainText('Every category at 1')
  await expectNoHorizontalScroll(page)
})

test('the gear is a toggle: a second click returns to the page, filters and all', async ({ page }) => {
  const phone = isMobile(page)
  await page.goto(`/activity?tab=pickups${phone ? '&ff=mobile' : ''}`)
  const gear = page.getByRole('link', { name: 'Settings' })
  await gear.click()
  if (phone) await expect(page).toHaveURL(/\/settings$/)
  else {
    await expect(page).toHaveURL(/\/activity\?tab=pickups/)
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  }
  await gear.click()
  await expect(page).toHaveURL(/\/activity\?tab=pickups/)
  if (!phone) await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0)

  if (phone) {
    // Opened over the menu, and closed over it: the menu does not come back.
    await page.getByRole('button', { name: 'Menu', exact: true }).click()
    await gear.click()
    await expect(page).toHaveURL(/\/settings$/)
    await page.getByRole('button', { name: 'Menu', exact: true }).click()
    await gear.click()
    await expect(page).toHaveURL(/\/activity\?tab=pickups/)
    await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveCount(0)
  }

  // Opened from its own address there is no page to return to: Home.
  const direct = await page.context().newPage()
  await direct.goto(new URL('/settings', page.url()).href)
  await expect(direct.getByRole('link', { name: 'Close Settings' })).toHaveAttribute('href', '/')
  await direct.close()
})
