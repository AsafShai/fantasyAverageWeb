import { mockApi } from './support/mockApi'
import { expect, isMobile, test } from './support/test'

const badges = {
  date: '2026-10-19',
  badges: [
    { player: 'Alpha Star', team: 'LAL', team_name: 'Los Angeles Lakers', status: 'Out', source: 'espn', injury: '', reason: 'no_game', return_date: '2026-10-22' },
    { player: 'Bench Guy', team: 'BOS', team_name: 'Boston Celtics', status: 'Day-To-Day', source: 'espn', injury: '', reason: 'not_submitted', return_date: '2026-10-21' },
  ],
}

const nextGames = {
  teams: {
    LAL: { game_id: '11', date: '2026-10-24', start_time: '2026-10-24T23:30:00Z', opponent_abbreviation: 'DEN', is_home: true },
    BOS: { game_id: '22', date: '2026-10-21', start_time: '2026-10-21T23:30:00Z', opponent_abbreviation: 'NYK', is_home: false },
  },
}

test('ESPN Out and Day-To-Day badges show the return date', async ({ page }) => {
  const phone = isMobile(page)
  await mockApi(page, { '/injuries/badges': badges, '/nba/next-games': nextGames })
  await page.goto(phone ? '/players?ff=mobile' : '/players')

  const out = page.getByRole('button', { name: 'Out (ESPN status), return date' })
  await expect(out).toBeVisible()

  if (phone) {
    await out.click()
  } else {
    await out.hover()
    await expect(page.getByRole('tooltip')).toContainText('Alpha Star')
    await expect(page.getByRole('tooltip')).toContainText('Expected back Oct 22nd (in 3 days)')
    await page.mouse.move(0, 0)
    await expect(page.getByRole('tooltip')).toHaveCount(0)
    await out.click()
  }

  const tip = page.getByRole('tooltip')
  await expect(tip).toContainText('Alpha Star')
  await expect(tip).toContainText('Expected back Oct 22nd (in 3 days)')
  expect(await tip.locator('div').nth(1).evaluate((el) => el.getClientRects().length)).toBe(1)
  if (phone) {
    await expect(page.getByRole('button', { name: 'Close' })).toHaveCount(0)
    const box = await tip.boundingBox()
    expect(box?.width ?? 0).toBeLessThan((page.viewportSize()?.width ?? 390) - 16)
  }

  await page.mouse.click(0, 0)
  const dtd = page.getByRole('button', { name: 'Day-To-Day (ESPN status), return date' })
  await dtd.click()
  await expect(page.getByRole('tooltip')).toContainText('Bench Guy')
  await expect(page.getByRole('tooltip')).toContainText('Expected back Oct 21st (next game)')
  expect(await page.getByRole('tooltip').locator('div').nth(1).evaluate((el) => el.getClientRects().length)).toBe(1)
})
