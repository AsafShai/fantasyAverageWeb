import { test, expect, isMobile } from './support/test'
import { PROFILE_ID, mockProfileApis } from './support/profileMock'

// The Player Rankings category weights on the Player profile: the same saved
// record, so a punt set on Rankings, Trade or Fantasy Night moves the
// profile's rank and Z too.

const URL = `/player/${PROFILE_ID}`
const SHOTS = process.env.PROFILE_WEIGHTS_SHOTS

test('the profile follows the saved category weights', async ({ page }, info) => {
  await mockProfileApis(page)
  const target = isMobile(page) ? `${URL}?ff=mobile` : URL
  await page.goto(target)

  const panel = page.getByRole('button', { name: /Category weights/ })
  await expect(panel).toBeVisible()
  await expect(panel).toContainText('Even')
  await expect(panel).toHaveAttribute('aria-expanded', 'false')
  const evenZ = await page.getByTestId('fantasy-z').textContent()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-even.png`, fullPage: false })

  // A saved punt build, as Player Rankings stores it.
  await page.evaluate(() => {
    localStorage.setItem('fw:playerRankings.weights', JSON.stringify({ PTS: 0, 'FT%': 0, AST: 2 }))
  })
  await page.reload()

  await expect(panel).toContainText('Adjusted')
  await expect(panel).toContainText('PTS punt')
  await expect(panel).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByLabel(/^PTS z-score .*, punted$/)).toBeVisible()
  await expect(page.getByTestId('fantasy-z')).not.toHaveText(evenZ ?? '')
  if (SHOTS) {
    await panel.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-weighted.png`, fullPage: true })
  }

  // Back to even from the panel.
  await page.getByRole('button', { name: 'Reset to even' }).click()
  await expect(panel).toContainText('Even')
  await expect(page.getByTestId('fantasy-z')).toHaveText(evenZ ?? '')
})
