import type { Page } from '@playwright/test'
import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { LONG_NAME_PLAYER, mockTradeApi } from './support/tradeMocks'

// Step 4 of the mobile redesign: Trade Analyzer on a phone. One side at a
// time behind a Team A / Team B switch, then the category comparison.

async function pick(page: Page, button: RegExp, option: RegExp | string) {
  await page.getByRole('button', { name: button }).click()
  await page.getByRole('option', { name: option }).click()
}

test('desktop: Trade Analyzer keeps both columns', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await mockTradeApi(page)
  await page.goto('/trade?ff=mobile')
  await expect(page.getByRole('heading', { name: 'Team A' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Team B' })).toBeVisible()
  await expect(page.getByRole('radiogroup', { name: 'Side' })).toHaveCount(0)
})

test('desktop: team category ranks follow the time period', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await mockTradeApi(page)
  await page.goto('/trade')
  await page.getByRole('combobox').first().selectOption({ label: 'Trust the process' })
  const heading = page.getByRole('heading', { name: /^Team Category Rankings/ })
  const ranks = page.locator('table').first()
  await expect(heading).toHaveText('Team Category Rankings · Season')
  await expect(ranks.locator('tbody td').nth(2)).toHaveText('12')

  await page.getByRole('button', { name: /Last 7 Days/ }).click()
  await expect(heading).toHaveText('Team Category Rankings · Last 7 days')
  await expect(ranks.locator('tbody td').nth(2)).toHaveText('3')
})

test('desktop: period sits with the results; Z-scores hide at once; move works in every layout', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await mockTradeApi(page)
  await page.goto('/trade')
  const teamSelects = page.getByRole('combobox').filter({ has: page.getByRole('option', { name: 'Choose a team...' }) })
  await teamSelects.nth(0).selectOption({ label: 'Trust the process' })
  await teamSelects.nth(1).selectOption({ label: 'DORELIT' })
  for (const [index, name] of [[0, /Josh Giddey/], [1, /Jrue Holiday/]] as const) {
    await page.getByRole('button', { name: /Select a player to add/ }).nth(index).click()
    await page.getByRole('option', { name }).click()
    await page.getByRole('button', { name: 'Add', exact: true }).nth(index).click()
  }

  // The period is between the team columns and the selected players, not at the top of the page.
  const period = page.getByRole('region', { name: 'Stats period' })
  const teamB = page.getByRole('heading', { name: 'Team B' })
  const selected = page.getByRole('heading', { name: 'Selected players' })
  const [periodBox, teamBBox, selectedBox] = await Promise.all([period.boundingBox(), teamB.boundingBox(), selected.boundingBox()])
  expect(periodBox!.y).toBeGreaterThan(teamBBox!.y)
  expect(periodBox!.y).toBeLessThan(selectedBox!.y)
  await period.getByRole('button', { name: /Last 7 Days/ }).click()
  await expect(page.getByText(/^Last 7 days · per game/)).toBeVisible()

  // One tap hides every Z-score column; the raw stats stay.
  const board = page.getByRole('region', { name: 'Selected players' })
  await page.getByText('Columns', { exact: true }).click()
  await page.getByRole('button', { name: 'Hide all Z-scores columns' }).click()
  await expect(board.locator('thead')).not.toContainText('_z')
  await expect(board.locator('thead')).toContainText('PTS')
  await page.getByRole('button', { name: 'Show all Z-scores columns' }).click()
  await expect(board.locator('thead').first()).toContainText('PTS_z')

  // With a third team, each layout lets you move a player, By receiving team included.
  await page.getByRole('button', { name: '+ Add team' }).click()
  await page.getByLabel('Add a team').getByRole('option', { name: "Khachapuri's" }).click()
  const layouts = page.getByRole('group', { name: 'Selected players' })
  for (const layout of ['By rank', 'By team', 'By receiving team']) {
    await layouts.getByRole('button', { name: layout }).click()
    await expect(board.getByRole('button', { name: 'Move Josh Giddey, now going to DORELIT' })).toBeVisible()
  }
  await board.getByRole('button', { name: /^Move Josh Giddey/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Send Josh Giddey to' })
  await expect(dialog.getByRole('button', { name: /DORELIT/ })).toHaveAttribute('aria-current', 'true')
  await dialog.getByRole('button', { name: /Khachapuri's/ }).click()
  await expect(board.getByRole('button', { name: "Move Josh Giddey, now going to Khachapuri's" })).toBeVisible()
  await expect(board.getByRole('heading', { name: "Khachapuri's" })).toBeVisible()
})

test.describe('phone Trade Analyzer', () => {
  test.skip(({ page }) => !isMobile(page), 'phone only')

  test('team vs team: pick both sides, compare by category', async ({ page }) => {
    await mockTradeApi(page)
    await page.goto('/trade?ff=mobile')

    await expect(page.getByRole('heading', { name: '🔄 Trade Analyzer' })).toBeVisible()
    for (const name of ['Trade mode', 'Side']) await expect(page.getByRole('radiogroup', { name })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '📅 Full Season' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText('Select a team to view available players')).toBeVisible()
    await expect(page.getByText('No Trade Selected')).toBeVisible()

    // Side A
    await pick(page, /^Select Team: Choose a team/, 'Trust the process')
    await expect(page.getByRole('list', { name: 'Team Category Rankings' })).toContainText('3PM12')
    await expect(page.getByText('3 players available')).toBeVisible()
    // Team ranks follow the period, like the players' stats.
    await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '🔥 Last 7 Days' }).click()
    await expect(page.getByRole('list', { name: 'Team Category Rankings' })).toContainText('3PM3')
    await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '📅 Full Season' }).click()
    await expect(page.getByRole('list', { name: 'Team Category Rankings' })).toContainText('3PM12')
    await pick(page, /^Add Players:/, /^Josh Giddey/)
    await expect(page.getByRole('heading', { name: 'Selected players' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Josh Giddey' })).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Team A (1)' })).toBeChecked()

    // Side B, kept in the URL
    await page.getByRole('radio', { name: 'Team B' }).click()
    await expect(page).toHaveURL(/\/trade\?side=B$/)
    await pick(page, /^Select Team: Choose a team/, 'DORELIT')
    await pick(page, /^Add Players:/, /^Jrue Holiday/)

    // Each team card lists what that side receives, next to each other.
    const cards = page.locator('.tc-versus__teams .tc-team-card')
    await expect(cards).toHaveCount(2)
    await expect(cards.nth(0)).toContainText('Trust the process')
    await expect(cards.nth(0)).toContainText('Jrue Holiday')
    await expect(cards.nth(1)).toContainText('DORELIT')
    await expect(cards.nth(1)).toContainText('Josh Giddey')
    const [boxA, boxB] = [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()]
    expect(Math.abs(boxA!.y - boxB!.y), 'cards side by side').toBeLessThan(2)

    // Phone shows the 8 categories collapsed; minutes and games are a tap away.
    const rows = page.getByRole('table', { name: 'Category comparison' })
    for (const cat of ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS']) {
      const pill = rows.getByRole('button', { name: new RegExp(`^${cat}`) })
      await expect(pill).toBeVisible()
      await expect(pill).toHaveAttribute('aria-expanded', 'false')
    }
    await expect(page.getByRole('button', { name: /Columns|cats only/ })).toHaveCount(0)
    // Totals, Per game and MIN & GP share one row.
    const toolbarTops = await page.locator('.tc-toolbar button').evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().top)))
    expect(toolbarTops).toHaveLength(3)
    expect(new Set(toolbarTops).size, 'one toolbar row').toBe(1)
    await expect(page.locator('.tc-detail-grid')).toHaveCount(0)
    await page.getByRole('button', { name: 'Show minutes and games played' }).click()
    await expect(page.locator('.tc-detail-grid')).toContainText('MIN')
    await expect(page.locator('.tc-detail-grid')).toContainText('GP')
    await page.getByRole('button', { name: 'Show minutes and games played' }).click()
    await expect(page.locator('.tc-detail-grid')).toHaveCount(0)

    // Totals / Per game live in the comparison now.
    await page.getByRole('button', { name: 'Totals', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Totals', exact: true })).toHaveAttribute('aria-pressed', 'true')

    // The logo header stays at the top while scrolling.
    await page.evaluate(() => window.scrollTo(0, 400))
    expect((await page.locator('header.mr-hdr').boundingBox())!.y).toBe(0)

    // Remove a player: the comparison goes back to its empty state.
    await page.getByRole('button', { name: 'Remove Jrue Holiday' }).click()
    await expect(page.getByText('No Trade Selected')).toBeVisible()
    await expectNoHorizontalScroll(page)
  })

  test('selected players: a long name stays in its cell, the period sits above the results, and every layout can move a player', async ({ page }) => {
    await mockTradeApi(page, { extra: { 2: [LONG_NAME_PLAYER] } })
    await page.goto('/trade?ff=mobile')
    await pick(page, /^Select Team: Choose a team/, 'Trust the process')
    await pick(page, /^Add Players:/, /^Josh Giddey/)
    await page.getByRole('radio', { name: 'Team B' }).click()
    await pick(page, /^Select Team: Choose a team/, 'DORELIT')
    await pick(page, /^Add Players:/, /^Nickeil Alexander-Walker/)

    // The name and its × stay inside the pinned name cell instead of running over the Fantasy column.
    // (The phone table is a region of the same name inside the board.)
    const board = page.getByRole('region', { name: 'Selected players' }).first()
    const remove = board.getByRole('button', { name: 'Remove Nickeil Alexander-Walker' })
    const name = board.getByRole('link', { name: 'Nickeil Alexander-Walker' })
    const cell = board.locator('td.mr-pr-pin-name').filter({ has: page.getByRole('button', { name: 'Remove Nickeil Alexander-Walker' }) })
    const fantasy = cell.locator('xpath=following-sibling::td[1]')
    const [cellBox, nameBox, removeBox, fantasyBox] = await Promise.all([cell.boundingBox(), name.boundingBox(), remove.boundingBox(), fantasy.boundingBox()])
    expect(nameBox!.x + nameBox!.width).toBeLessThanOrEqual(removeBox!.x)
    expect(removeBox!.x + removeBox!.width).toBeLessThanOrEqual(cellBox!.x + cellBox!.width)
    expect(cellBox!.x + cellBox!.width).toBeLessThanOrEqual(fantasyBox!.x + 1)

    // The period chips sit right above the selected players, below the team cards.
    const period = page.getByRole('region', { name: 'Stats period' })
    const [periodBox, headingBox] = await Promise.all([period.boundingBox(), board.getByRole('heading', { name: 'Selected players' }).boundingBox()])
    expect(periodBox!.y).toBeGreaterThan((await page.getByRole('heading', { name: 'Team B' }).boundingBox())!.y)
    expect(periodBox!.y).toBeLessThan(headingBox!.y)
    await expect(period).toContainText('Stats period · Season')

    // With a third team, every layout offers the move, By receiving team included.
    await pick(page, /^Add a team/, "Khachapuri's")
    const layouts = page.getByRole('radiogroup', { name: 'Selected players' })
    for (const layout of ['By rank', 'By team', 'By receiving team']) {
      await layouts.getByRole('radio', { name: layout }).click()
      await expect(board.getByRole('button', { name: 'Move Nickeil Alexander-Walker, now going to Trust the process' })).toBeVisible()
    }
    await board.getByRole('button', { name: /^Move Nickeil Alexander-Walker/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Khachapuri's/ }).click()
    await expect(board.getByRole('button', { name: "Move Nickeil Alexander-Walker, now going to Khachapuri's" })).toBeVisible()
    await expectNoHorizontalScroll(page)
  })

  test('team vs free agents: search the pool on side B', async ({ page }) => {
    await mockTradeApi(page)
    await page.goto('/trade?ff=mobile')
    await page.getByRole('radio', { name: '🆓 Team vs Free Agents' }).click()
    await expect(page.getByText('Compare your team players against free agents')).toBeVisible()
    await pick(page, /^Select Team: Choose a team/, 'Trust the process')
    await pick(page, /^Add Players:/, /^Jayson Tatum/)

    await page.getByRole('radio', { name: 'Free Agents', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Free Agent Pool' })).toBeVisible()
    await expect(page.getByText('2 free agents available')).toBeVisible()
    await page.getByLabel('Search Free Agents & Waivers').fill('zia')
    await page.getByRole('list', { name: 'Free agent results' }).getByRole('button', { name: /Ziaire Williams/ }).click()
    await expect(page.getByRole('heading', { name: 'Selected players' })).toBeVisible()

    // Both cards are your team's move: what it drops and what it adds.
    const cards = page.locator('.tc-versus__teams .tc-team-card')
    await expect(cards.nth(0)).toContainText('Trust the process')
    await expect(cards.nth(0)).toContainText(/drops/i)
    await expect(cards.nth(0)).toContainText('Jayson Tatum')
    await expect(cards.nth(1)).toContainText(/adds/i)
    await expect(cards.nth(1)).toContainText('Ziaire Williams')
    await expect(page.getByRole('table', { name: 'Category comparison' }).getByRole('button', { name: /^PTS/ })).toBeVisible()
    await expectNoHorizontalScroll(page)
  })
})
