import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { mockApi } from './support/mockApi'

// Real games parsed by the backend and slimmed to the plays the rebuild needs:
// MEM @ CLE (2026-11-18), and DET @ IND (2026-12-13), with two ejections and
// nine technicals.
const fixture = (id: string) =>
  JSON.parse(readFileSync(new URL(`../src/components/boxScores/__tests__/fixtures/boxscore-${id}.json`, import.meta.url), 'utf8'))
const BOX = fixture('401910007')
const FOULED = fixture('401910100')

async function mockGame(page: Page, box: typeof BOX, date: string) {
  const side = (key: 'away' | 'home') => {
    const { team_id, name, short_name, abbreviation, logo, color, record, score, winner } = box[key]
    return { team_id, name, short_name, abbreviation, logo, color, record, score, winner }
  }
  await mockApi(page, {
    '/nba/season': { start: '2026-10-01', end: '2027-04-30' },
    [`/nba/games/${box.game_id}/boxscore`]: box,
    '/nba/scoreboard': {
      date,
      games: [{ game_id: box.game_id, status: 'final', status_detail: 'Final', start_time: box.start_time, broadcast: '', venue: box.venue, away: side('away'), home: side('home') }],
    },
    '/nba/scoreboard/values': null,
  })
}

test('Rotation card: open, pick two players, see the time they shared', async ({ page }) => {
  await mockGame(page, BOX, '2026-11-18')
  const mobile = isMobile(page)
  await page.goto(`/box-scores?date=2026-11-18&game=${BOX.game_id}${mobile ? '&ff=mobile' : ''}`)
  const toggle = page.getByRole('button', { name: /^Rotation/ })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByTestId('rotation-row')).toHaveCount(12)

  await page.getByRole('button', { name: /^Compare Cam Spencer/ }).click()
  await page.getByRole('button', { name: /^Compare Jaylen Wells/ }).click()
  await expect(page.getByTestId('rotation-together')).toContainText('Spencer + Wells')

  if (mobile) {
    await page.getByRole('group', { name: 'Zoom the timeline' }).getByRole('button', { name: 'Q4' }).click()
    await expect(page.getByTestId('rotation-together')).toContainText('in Q4')
    for (const row of await page.getByTestId('rotation-row').all()) {
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(40)
    }
    await expectNoHorizontalScroll(page)
  } else {
    await page.getByRole('button', { name: /^Jaylen Wells, stint 2 of 3/ }).hover()
    await expect(page.getByText('of it with all picked players')).toBeVisible()
  }

  // Remembered open across reloads.
  await page.reload()
  await expect(page.getByRole('button', { name: /^Rotation/ })).toHaveAttribute('aria-expanded', 'true')
})

test('Rotation card: fouls, technicals and ejections on the timeline', async ({ page }) => {
  await mockGame(page, FOULED, '2026-12-13')
  const mobile = isMobile(page)
  await page.goto(`/box-scores?date=2026-12-13&game=${FOULED.game_id}${mobile ? '&ff=mobile' : ''}`)
  await page.getByRole('button', { name: /^Rotation/ }).click()
  await expect(page.getByTestId('rotation-row')).toHaveCount(12)

  // Robinson's last marker: two technicals and the ejection.
  const eject = page.getByRole('button', { name: /^Duncan Robinson, .*Ejected/ })
  await expect(eject).toBeVisible()
  // Markers sit inside the track, never past its ends.
  for (const mark of await page.getByTestId('rotation-call').all()) {
    const box = (await mark.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(16)
  }

  if (mobile) {
    await eject.click()
    await expect(page.getByTestId('rotation-callout')).toContainText('Second technical: automatic ejection')
    // A tap on a marker is not a pick.
    await expect(page.getByRole('button', { name: /^Compare Duncan Robinson/ })).toHaveAttribute('aria-pressed', 'false')
    await page.getByRole('button', { name: 'Close call details' }).click()
    await expect(page.getByTestId('rotation-callout')).toHaveCount(0)
    await page.getByRole('group', { name: 'Zoom the timeline' }).getByRole('button', { name: 'Q4' }).click()
    for (const row of await page.getByTestId('rotation-row').all()) {
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(40)
    }
    await expectNoHorizontalScroll(page)
  } else {
    await eject.hover()
    await expect(page.getByTestId('rotation-detail')).toContainText('Second technical: automatic ejection')
  }

  // Off, and remembered off.
  const fouls = page.getByRole('button', { name: mobile ? 'Fouls' : 'Fouls on the timeline', exact: true })
  await fouls.click()
  await expect(page.getByTestId('rotation-call')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('button', { name: mobile ? 'Fouls' : 'Fouls on the timeline', exact: true })).toHaveAttribute('aria-pressed', 'false')
})
