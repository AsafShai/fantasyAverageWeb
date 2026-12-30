import type { Page } from '@playwright/test'
import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'

// Features that used to sit behind removed feature flags (FF_TODAY_HUB,
// FF_NAV_REORG, FF_SCHEDULE, FF_MATCHUP_QUALITY, FF_CUSTOM_RANGE, FF_MINIGAMES,
// FF_TRENDS, FF_PLAYER_RANKINGS). They must render with no env configuration.

test('home is the Today hub', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Rank movers' })).toBeVisible()
})

test('/shots redirects to the tabbed Analytics page', async ({ page }) => {
  await page.goto('/shots')
  await expect(page).toHaveURL(/\/analytics$/)
  for (const tab of ['Rankings Over Time', 'Shooting Stats']) {
    await expect(page.getByRole('button', { name: tab })).toBeVisible()
  }
})

test('the heatmap moved from Analytics to Standings: old links follow, and the switch is remembered', async ({ page }) => {
  await page.goto('/analytics?tab=heat')
  await expect(page).toHaveURL(/\/rankings\?view=standings&heat=1$/)
  const heatmap = page.getByRole('switch', { name: /heatmap/i })
  await expect(heatmap).toBeChecked()
  const cell = page.getByRole('row').filter({ hasText: 'Fantasy One' }).getByRole('cell').last()
  await expect(cell).toHaveAttribute('style', /background-color/)
  await page.goto('/rankings?view=standings')
  await expect(heatmap).toBeChecked()
  await heatmap.click()
  await expect(cell).not.toHaveAttribute('style', /background-color/)
  await page.goto('/rankings?view=standings')
  await expect(heatmap).not.toBeChecked()
})

test('Players: slate picker, matchup column and schedule view', async ({ page }) => {
  await page.goto('/players')
  await expect(page.getByText('Alpha Star').first()).toBeVisible()
  await expect(page.getByText('Slate', { exact: true })).toBeVisible()
  await expect(page.getByText('Only playing on slate')).toBeVisible()
  await expect(page.locator('th', { hasText: 'Matchup' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Custom' })).toBeVisible()

  await page.getByRole('button', { name: 'Schedule', exact: true }).click()
  await expect(page.locator('th', { hasText: 'Matchup' })).toBeHidden()
  await expect(page.locator('th', { hasText: 'Games' })).toBeVisible()
})

/** The view buttons over the players: short names on a phone. */
const view = (page: Page, desktop: string, phone = desktop) =>
  page.getByRole('radiogroup', { name: 'What the table shows' }).getByRole('radio', { name: isMobile(page) ? phone : desktop, exact: true })

test('Team page: periods and the schedule are one click from the night', async ({ page }) => {
  await page.goto(isMobile(page) ? '/team/1?ff=mobile' : '/team/1')
  const board = page.getByTestId('team-board')
  await view(page, 'Season').click()
  await expect(page).toHaveURL(/mode=stats/)
  await expect(board.getByRole('columnheader', { name: /FG%|Field goals/ })).toHaveCount(1)
  await expect(board.getByRole('columnheader', { name: /USG%|Usage/ })).toHaveCount(1)
  await view(page, 'Schedule').click()
  await expect(page).toHaveURL(/mode=schedule/)
  await expect(board.getByRole('columnheader', { name: /FG%|Field goals/ })).toHaveCount(0)
  await expect(board.getByTestId('team-row').first()).toBeVisible()
  await view(page, 'This night', 'Night').click()
  await expect(page).not.toHaveURL(/mode=/)
})

test('Team page: opens on the night, with its players, lines and moves', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-05T12:00:00-05:00'))
  const days: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname.endsWith('/teams/1/roster-day')) days.push(url.searchParams.get('date') ?? 'today')
  })
  await page.goto(isMobile(page) ? '/team/1?ff=mobile' : '/team/1')
  await expect(view(page, 'This night', 'Night')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('roster-day-note')).toHaveText('Lineup at lock · 7:00 PM ET')

  const walker = page.getByTestId('team-row').filter({ hasText: 'Walker' }).filter({ hasText: 'Jarace' })
  await expect(walker).toContainText('6/15')
  await expect(walker.getByText('Dropped')).toBeVisible()

  const moves = page.getByTestId('roster-day-moves')
  await expect(moves.getByText('+ Egor Demin')).toBeVisible()
  await moves.getByRole('button', { name: '+ Jarace Walker' }).click()
  await expect(walker).toHaveClass(/mr-tm-lit/)

  await page.getByTestId('night-strip').getByRole('button', { name: /^Sunday, November 1: 4 players have a game, 1 on a back-to-back/ }).click()
  await expect(page).toHaveURL(/day=2026-11-01/)
  await expect.poll(() => days).toContain('2026-11-01')
  await expectNoHorizontalScroll(page)
})

test('Minigames hub lists all four games', async ({ page }) => {
  await page.goto('/minigames')
  for (const game of ['Hangman', 'Who He Play For?', 'Who Am I?', 'Now You See Me']) {
    await expect(page.getByRole('heading', { name: game })).toBeVisible()
  }
})

test('search covers the graduated pages', async ({ page }) => {
  test.skip(isMobile(page), 'keyboard shortcut is desktop-only')
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  await page.keyboard.press('Control+k')
  const dialog = page.getByRole('dialog')
  for (const label of ['Player Rankings', 'Player Trends', 'Season Schedule', 'Now You See Me']) {
    await dialog.getByRole('combobox').fill(label)
    await expect(dialog.getByText(label, { exact: true })).toBeVisible()
  }
})
