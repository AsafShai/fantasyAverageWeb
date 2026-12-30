import { test, expect, isMobile } from './support/test'

const GROUPS = ['League', 'Players', 'Insights', 'Tools', 'Minigames', 'NBA']

test.describe('desktop nav', () => {
  test.skip(({ page }) => isMobile(page), 'desktop only')

  test('shows the grouped nav and navigates from a dropdown', async ({ page }) => {
    await page.goto('/')
    const nav = page.getByRole('navigation')
    for (const group of GROUPS) {
      await expect(nav.getByRole('button', { name: new RegExp(group) })).toBeVisible()
    }

    await nav.getByRole('button', { name: /Insights/ }).click()
    await page.getByRole('menuitem', { name: /Player Trends/ }).click()
    await expect(page).toHaveURL(/\/trends$/)
    await expect(page.getByRole('heading', { level: 1, name: /Trends/ })).toBeVisible()
  })

  test('the tools to the right of the divider have room between them', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')
    const nav = page.getByRole('navigation', { name: 'Main' })
    const team = (await nav.getByRole('combobox', { name: 'My team' }).boundingBox())!
    const search = (await nav.getByRole('button', { name: 'Search' }).boundingBox())!
    const dark = (await nav.getByRole('button', { name: 'Toggle dark mode' }).boundingBox())!
    const gear = (await nav.getByRole('link', { name: 'Settings' }).boundingBox())!
    expect(search.x - (team.x + team.width)).toBeGreaterThanOrEqual(8)
    expect(dark.x - (search.x + search.width)).toBeGreaterThanOrEqual(8)
    expect(gear.x - (dark.x + dark.width)).toBeGreaterThanOrEqual(8)
  })

  test('clicking a group that hover just opened keeps it open', async ({ page }) => {
    await page.goto('/')
    const button = page.getByRole('navigation').getByRole('button', { name: /Insights/ })
    await button.hover()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await page.waitForTimeout(300)
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('menu')).toBeVisible()

    // Once the click owns the menu, a second click closes it.
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  test('clicking a closed group with the mouse already on it opens it', async ({ page }) => {
    await page.goto('/')
    const button = page.getByRole('navigation').getByRole('button', { name: /Insights/ })
    await button.hover()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    // Close it with Escape while the mouse stays on the button.
    await button.press('Escape')
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('menu')).toBeVisible()
  })

  test('clicking a focused group without hovering opens it', async ({ page }) => {
    await page.goto('/')
    const button = page.getByRole('navigation').getByRole('button', { name: /Insights/ })
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    // Fire the click without moving the mouse, as an assistive tech activation does.
    await button.dispatchEvent('click')
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('menu')).toBeVisible()
  })

  test('Escape and clicking outside close the menu', async ({ page }) => {
    await page.goto('/')
    const button = page.getByRole('navigation').getByRole('button', { name: /Insights/ })
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await button.press('Escape')
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByRole('menu')).toBeHidden()

    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await page.getByRole('heading', { level: 1, name: 'Today' }).click()
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByRole('menu')).toBeHidden()
  })

  test('Enter, Space and ArrowDown work from the keyboard', async ({ page }) => {
    await page.goto('/')
    const button = page.getByRole('navigation').getByRole('button', { name: /Insights/ })
    await button.focus()

    // Each opens the menu and goes to its first page; Escape goes back to the button.
    for (const key of ['Enter', 'Space', 'ArrowDown']) {
      await page.keyboard.press(key)
      await expect(button).toHaveAttribute('aria-expanded', 'true')
      await expect(page.getByRole('menuitem').first()).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(button).toHaveAttribute('aria-expanded', 'false')
      await expect(button).toBeFocused()
    }

    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitem').first()).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitem').nth(1)).toBeFocused()
    await page.keyboard.press('Space')
    await expect(page).toHaveURL(/\/trends$/)
    await expect(page.getByRole('main')).toBeFocused()
  })

  test('the logo links home', async ({ page }) => {
    await page.goto('/teams')
    await page.getByRole('link', { name: /Fantasy League/ }).click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  })

  test('Ctrl+K opens search and Enter navigates', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
    await page.keyboard.press('Control+k')
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByPlaceholder(/Search players, teams, pages/).fill('Season Schedule')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/schedule$/)
    await expect(dialog).toBeHidden()
  })

  test('searching "heatmap" turns it on, from the standings page too', async ({ page }) => {
    await page.goto('/rankings')
    await expect(page.getByRole('heading', { name: 'Team Rankings (Averages)' })).toBeVisible()
    await page.keyboard.press('Control+k')
    await page.getByRole('dialog').getByPlaceholder(/Search players, teams, pages/).fill('heatmap')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Team Standings (Averages)' })).toBeVisible()
    await expect(page.getByRole('switch', { name: /heatmap/i })).toBeChecked()
  })
})

test.describe('mobile nav', () => {
  test.skip(({ page }) => !isMobile(page), 'mobile only')

  test('hamburger menu opens, expands a group and navigates', async ({ page }) => {
    await page.goto('/')
    const toggle = page.getByRole('button', { name: 'Toggle navigation menu' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await toggle.tap()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')

    const group = page.getByRole('button', { name: /Minigames/ })
    await group.tap()
    await expect(group).toHaveAttribute('aria-expanded', 'true')
    await page.getByRole('link', { name: /Hangman/ }).tap()

    await expect(page).toHaveURL(/\/minigames\/hangman$/)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  test('header tap targets are at least 40px', async ({ page }) => {
    await page.goto('/')
    for (const name of ['Search', 'Toggle dark mode', 'Toggle navigation menu']) {
      const box = await page.getByRole('button', { name, exact: true }).boundingBox()
      expect(box, name).not.toBeNull()
      expect(Math.min(box!.width, box!.height), name).toBeGreaterThanOrEqual(40)
    }
  })

  test('search icon opens the search dialog', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Search', exact: true }).tap()
    await expect(page.getByRole('dialog')).toBeVisible()
  })
})

test('a new page opens at its top; Back returns to where you were', async ({ page }) => {
  await page.goto('/trends')
  await expect(page.getByRole('heading', { level: 1, name: /Trends/ }).last()).toBeVisible()
  // Room to scroll on every page, whatever the mocks return.
  await page.addStyleTag({ content: 'main { min-height: 3000px }' })
  await page.evaluate(() => window.scrollTo(0, 900))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900)

  // The home link is in the sticky header, so clicking it does not scroll.
  await page.getByRole('link', { name: 'Fantasy League' }).first().click()
  await expect(page).toHaveURL(/\/$/)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)

  await page.goBack()
  await expect(page).toHaveURL(/\/trends$/)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900)
})
