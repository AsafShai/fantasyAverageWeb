import type { Page } from '@playwright/test'
import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { fixture, mockApi } from './support/mockApi'

// The fixture's two players: Alpha Star (LAL) starts and Bench Guy (BOS) sits.

type Fx = { players: Array<Record<string, unknown>> }

const players = () => {
  const data = fixture<Fx>('players')
  return { ...data, players: data.players.map((p, i) => ({ ...p, player_id: 100 + i })) }
}
const tonight = (opponent: string, is_home: boolean, game_id: string) => ({
  game_id, date: '2026-10-19', start_time: '2026-10-19T23:30:00Z', opponent_abbreviation: opponent, is_home,
})

const mock = (page: Page, slots: Record<number, string>) => mockApi(page, {
  '/players/': players(),
  '/league/lineup-slots': { slots },
  '/nba/next-games': { teams: { LAL: tonight('DEN', true, '11'), BOS: tonight('NYK', false, '22') } },
})

test('Benched stars: a good player on the bench tonight, by fantasy team', async ({ page }) => {
  await mock(page, { 100: 'PG', 101: 'BE' })
  await page.goto('/')
  const card = page.getByRole('region', { name: 'Benched stars' })
  await expect(card.getByRole('heading', { level: 3 })).toHaveText(/Fantasy One.*1 player/)
  await expect(card.getByRole('listitem')).toHaveText(/Bench Guy.*BOS · C · @ NYK.*Season#2Last 30#2/)
  await expectNoHorizontalScroll(page)

  await card.getByLabel('Fantasy team').selectOption('Second Team (0)')
  await expect(card).toContainText('Second Team has no star on the bench tonight.')

  await card.getByRole('button', { name: 'Benched stars' }).click()
  await expect(card.getByText('1 player on 1 team tonight')).toBeVisible()
  await page.reload()
  await expect(card.getByText('1 player on 1 team tonight')).toBeVisible()
  await expect(card.getByLabel('Fantasy team')).toHaveCount(0)
})

test('Benched stars: nobody when everyone starts', async ({ page }) => {
  await mock(page, { 100: 'PG', 101: 'C' })
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Benched stars' })).toContainText('No star on the bench tonight.')
})

test('Next game: plain text in search, a box score link in the player sheet', async ({ page }) => {
  await mock(page, {})
  await page.goto('/?ff=mobile')
  await page.getByRole('button', { name: /search/i }).first().click()
  const search = page.getByRole('dialog', { name: 'Search' })
  await search.getByPlaceholder(/Search players/).fill('alpha')
  await expect(search.getByText('Tonight vs DEN')).toBeVisible()
  await expect(search.getByRole('link')).toHaveCount(0)

  if (!isMobile(page)) return
  await search.getByText('Star', { exact: false }).first().click()
  await page.getByRole('link', { name: /^Next game: Tonight vs DEN/ }).click()
  await expect(page).toHaveURL(/\/box-scores\?date=2026-10-19&game=11$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
