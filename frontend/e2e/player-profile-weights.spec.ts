import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { PROFILE_ID, mockProfileApis } from './support/profileMock'

// The category weights are set on Settings. The Player profile only follows
// them: its rank and Z move, and a small tag says whose weights they are.

const URL = `/player/${PROFILE_ID}`

test('the profile follows the weights set on Settings', async ({ page }) => {
  await mockProfileApis(page)
  const flag = isMobile(page) ? '?ff=mobile' : ''
  await page.goto(URL + flag)
  const score = page.getByTestId('fantasy-z')
  await expect(score).toBeVisible()
  const evenZ = (await score.textContent())!
  const tag = page.getByTestId('your-weights')
  await expect(tag).toHaveCount(0)
  await expect(page.getByRole('slider', { name: /weight$/ })).toHaveCount(0)

  await page.goto(`/settings${flag}`)
  const row = page.locator('div').filter({ has: page.getByRole('slider', { name: 'PTS weight' }) }).last()
  await row.getByRole('button', { name: /punt/i }).click()
  await expect(page.getByRole('button', { name: /^Category weights/ })).toContainText('Adjusted')

  await page.goto(URL + flag)
  await expect(tag).toHaveText(/Your weights: PTS punt/)
  await expect(page.getByLabel(/^PTS z-score .*, punted$/)).toBeVisible()
  await expect(score).not.toHaveText(evenZ)
  await expectNoHorizontalScroll(page)

  await tag.click()
  await expect(page).toHaveURL(/\/settings/)
  await page.getByRole('button', { name: 'Reset to even' }).click()
  await page.goto(URL + flag)
  await expect(score).toHaveText(evenZ)
  await expect(tag).toHaveCount(0)
})

test('desktop weight sliders fit their card, wide or narrow', async ({ page }) => {
  test.skip(isMobile(page), 'Desktop grid layout')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/settings')
  const panel = page.getByRole('button', { name: /Category weights/ })
  const sliders = page.getByRole('slider', { name: /weight$/ })
  await expect(sliders).toHaveCount(8)

  const gridLayout = () => sliders.evaluateAll(inputs => {
    const rows = new Map<number, number>()
    const overflowing: string[] = []
    for (const input of inputs) {
      const card = input.parentElement!
      const box = card.getBoundingClientRect()
      rows.set(box.top, (rows.get(box.top) ?? 0) + 1)
      const spills = Array.from(card.children).some(child => {
        const rect = child.getBoundingClientRect()
        return rect.left < box.left || rect.right > box.right
      })
      if (spills || input.getBoundingClientRect().width < 40) {
        overflowing.push(input.getAttribute('aria-label') ?? '')
      }
    }
    return { columnsByRow: [...rows.values()], overflowing }
  })

  await expect.poll(gridLayout).toEqual({ columnsByRow: [4, 4], overflowing: [] })
  await sliders.last().locator('..').getByRole('button', { name: 'punt' }).click()
  await expect.poll(gridLayout).toEqual({ columnsByRow: [4, 4], overflowing: [] })

  // A desktop sidebar or split panel can reduce the available width without
  // crossing the viewport breakpoint.
  await panel.evaluate(button => { button.closest('section')!.style.maxWidth = '44rem' })
  await expect.poll(gridLayout).toEqual({ columnsByRow: [2, 2, 2, 2], overflowing: [] })
})
