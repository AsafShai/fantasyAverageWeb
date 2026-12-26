import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { PROFILE_ID, mockProfileApis } from './support/profileMock'

// The category weights are set on Settings. The Player profile only follows
// them: its rank and Z move.

const URL = `/player/${PROFILE_ID}`

test('the profile follows the weights set on Settings', async ({ page }) => {
  await mockProfileApis(page)
  const flag = isMobile(page) ? '?ff=mobile' : ''
  await page.goto(URL + flag)
  const score = page.getByTestId('fantasy-z')
  await expect(score).toBeVisible()
  const evenZ = (await score.textContent())!
  await expect(page.getByRole('slider', { name: /weight$/ })).toHaveCount(0)

  await page.goto(`/settings${flag}`)
  const row = page.locator('div').filter({ has: page.getByRole('slider', { name: 'PTS weight' }) }).last()
  await row.getByRole('button', { name: /punt/i }).click()
  await expect(page.getByRole('button', { name: /^Category weights/ })).toContainText('Adjusted')

  await page.goto(URL + flag)
  await expect(page.getByLabel(/^PTS z-score .*, punted$/)).toBeVisible()
  await expect(score).not.toHaveText(evenZ)
  await expectNoHorizontalScroll(page)

  await page.goto(`/settings${flag}`)
  await page.getByRole('button', { name: 'Reset to even' }).click()
  await page.goto(URL + flag)
  await expect(score).toHaveText(evenZ)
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

test('a punted category comes back by dragging its slider', async ({ page }) => {
  await page.goto(`/settings${isMobile(page) ? '?ff=mobile' : ''}`)
  const slider = page.getByRole('slider', { name: 'PTS weight' })
  const punt = slider.locator('..').getByRole('button', { name: /punt/i })
  await punt.click()
  await expect(slider).toHaveValue('0')
  await expect(punt).toHaveAttribute('aria-pressed', 'true')

  await slider.scrollIntoViewIfNeeded()
  const box = (await slider.boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 6, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.75, y, { steps: 5 })
  await expect(punt).toHaveAttribute('aria-pressed', 'false')
  // Down to 0 and up again without letting go.
  await page.mouse.move(box.x, y, { steps: 5 })
  await expect(punt).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.move(box.x + box.width * 0.75, y, { steps: 5 })
  await page.mouse.up()
  // The exact tenth depends on where the thumb was picked up.
  const value = Number(await slider.inputValue())
  expect(value).toBeGreaterThan(1.2)
  await expect(page.getByRole('button', { name: /^Category weights/ })).toContainText(`PTS ${value.toFixed(1)}`)
})
