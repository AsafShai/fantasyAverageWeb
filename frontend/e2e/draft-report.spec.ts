import { fixture, mockApi } from './support/mockApi'
import { draftMocks } from './support/draftMocks'
import { test, expect, expectNoHorizontalScroll, isMobile } from './support/test'

test.skip(!process.env.MR_DRAFT_PAGES, 'Set MR_DRAFT_PAGES=1 to enable Draft Report.')

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fw:myTeam.id', '1'))
  await mockApi(page, {
    ...draftMocks(),
    '/league/summary': { ...fixture<object>('league-summary'), season_start: '2026-07-01' },
  })
})

test('Draft Report keeps one team per column and one round per row', async ({ page }) => {
  await page.goto('/draft-report?ff=mobile')
  const board = page.getByRole('table', { name: 'Draft board' })
  await expect(board.getByRole('columnheader')).toHaveCount(13) // round + 12 teams
  await expect(board.getByRole('rowheader')).toHaveCount(13) // rounds, excluding header
  await expect(board.getByRole('row').nth(1).getByRole('cell')).toHaveCount(12)
  await expect(board.getByRole('columnheader', { name: /Oriel's Otherworldly Team.*My team/ })).toBeVisible()
  await expect(board.getByRole('row').nth(1).getByRole('link')).toHaveCount(12)
  await expect(page.getByRole('list', { name: 'Draft value legend' })).toBeVisible()

  const scroller = page.getByRole('region', { name: 'Scrollable draft board' })
  const round = board.getByRole('rowheader').first()
  const before = await round.boundingBox()
  await scroller.evaluate(el => { el.scrollLeft = el.scrollWidth })
  await expect.poll(() => scroller.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
  expect((await round.boundingBox())!.x).toBeCloseTo(before!.x, 0)
  await page.getByRole('button', { name: 'Jump to my team' }).click()
  await expect.poll(() => scroller.evaluate(el => el.scrollLeft)).toBeLessThan(3)
  await expectNoHorizontalScroll(page)
})

test('Draft Board aligns the rank and GP at the bottom of each cell', async ({ page }) => {
  const mocks = draftMocks()
  const picks = mocks['/league/draft-report'].picks
  const [shortPick, longPick] = picks
  for (const [pick, name] of [[shortPick, 'DJ'], [longPick, 'Nickeil Alexander-Walker']] as const) {
    const player = mocks['/players'].players.find(p => p.player_name === pick.player_name)!
    player.player_name = pick.player_name = name
  }
  // Give one team an extra second-round pick and leave the other team's cell empty.
  const [first, second] = picks.filter(pick => pick.round === 2)
  second.team_id = first.team_id
  second.team_name = first.team_name
  await mockApi(page, {
    ...mocks,
    '/league/summary': { ...fixture<object>('league-summary'), season_start: '2026-07-01' },
  })

  await page.goto('/draft-report?ff=mobile')
  const board = page.getByRole('table', { name: 'Draft board' })
  const cells = board.getByRole('row').nth(1).getByRole('cell')
  const shortName = cells.getByText('DJ', { exact: true })
  const longName = cells.getByText('Nickeil Alexander-Walker', { exact: true })
  await expect(longName).toBeVisible()
  expect((await longName.boundingBox())!.height).toBeGreaterThan((await shortName.boundingBox())!.height)

  const secondRound = board.getByRole('row').nth(2)
  await expect(secondRound.getByText('No pick', { exact: true })).toHaveCount(1)
  await expect(secondRound.locator('td').filter({ hasText: `#${first.pick} →` })).toContainText(`#${second.pick} →`)

  for (const row of [board.getByRole('row').nth(1), secondRound]) {
    const alignment = await row.getByRole('cell').evaluateAll(items => items.flatMap(cell => {
      const { top, bottom } = cell.getBoundingClientRect()
      const pick = cell.querySelector('.dr-board-pick')?.getBoundingClientRect()
      const stats = cell.querySelector('.dr-board-pick:last-child .dr-pick-line')?.getBoundingClientRect()
      return pick && stats ? [{ topInset: pick.top - top, bottomInset: bottom - stats.bottom }] : []
    }))
    expect(alignment.length).toBeGreaterThan(1)
    for (const { topInset, bottomInset } of alignment) {
      expect(topInset).toBeCloseTo(alignment[0].topInset, 0)
      expect(bottomInset).toBeCloseTo(alignment[0].bottomInset, 0)
    }
  }
})

test('draft insights, filters, and sorting still work', async ({ page }) => {
  await page.goto('/draft-report?ff=mobile')
  await expect(page.getByRole('heading', { name: 'Team Draft Value' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Biggest Fallers' })).toBeVisible()
  await page.getByRole('radio', { name: 'Totals' }).click()
  await expect(page.getByRole('radio', { name: 'Totals' })).toBeChecked()
  const picks = page.getByRole('table', { name: 'All picks' })
  await expect(picks.getByRole('row')).toHaveCount(14)
  if (isMobile(page)) {
    await page.getByRole('button', { name: /^Team: Oriel's/ }).click()
    await page.getByRole('option', { name: 'All teams' }).click()
  } else {
    await page.getByRole('combobox', { name: 'Team', exact: true }).selectOption('')
  }
  await expect(picks.getByRole('row')).toHaveCount(157)
  const value = picks.getByRole('button', { name: 'Value' })
  await value.click()
  await expect(picks.getByRole('columnheader', { name: 'Value' })).toHaveAttribute('aria-sort', 'ascending')
  await value.click()
  await expect(picks.getByRole('columnheader', { name: 'Value' })).toHaveAttribute('aria-sort', 'descending')
  await expectNoHorizontalScroll(page)
})
