import { draftMocks } from './support/draftMocks'
import { mockApi } from './support/mockApi'
import { expect, expectNoHorizontalScroll, isMobile, test } from './support/test'

test.skip(!process.env.MR_DRAFT_PAGES, 'Set MR_DRAFT_PAGES=1 to enable Undrafted Report.')

function faMocks() {
  const mocks = draftMocks()
  const drafted = new Set(mocks['/league/draft-report'].picks.map(pick => pick.player_name))
  const undrafted = mocks['/players'].players.filter(player => !drafted.has(player.player_name))
  undrafted.forEach((player, index) => {
    player.status = ['FREEAGENT', 'ONTEAM', 'WAIVERS'][index % 3]
    player.team_id = player.status === 'ONTEAM' ? 1 : 0
  })
  mocks['/league/activity'].moves = undrafted.map((player, index) => ({
    id: `pickup-${index}`,
    kind: index % 2 ? 'add' : 'waiver',
    at: '2026-10-19T12:00:00Z',
    team_id: index % 4 < 2 ? 1 : 2,
    other_team_id: null,
    trade_id: null,
    added: [{ player_id: player.player_id, name: player.player_name }],
    dropped: [],
  })).filter((_, index) => index % 5 !== 0)
  mocks['/league/activity'].current_pickups = undrafted.filter(player => player.status === 'ONTEAM').map(player => ({
    player_id: player.player_id, name: player.player_name, team_id: 1, start: '2026-10-20', end: '2026-11-06',
    days: 18, games_played: 9, team_games: 10, totals: {}, exit: 'on_roster', exit_trade_id: null,
    picked_up_after: null, value: { rank: 64, of: 300, z: 0.57, cat_z: {}, cat_rank: {} },
  }))
  return mocks
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fw:myTeam.id', '1'))
  await page.route(/a\.espncdn\.com\/.*\/headshots\/nba\//, route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36"><circle cx="18" cy="18" r="13" fill="#64748b"/></svg>',
  }))
})

test('Undrafted Report shows headshots, roster status, and historical pickups without sideways scrolling', async ({ page }) => {
  const mobile = isMobile(page)
  if (mobile) {
    await page.setViewportSize({ width: 320, height: 720 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
  }
  const mocks = faMocks()
  await mockApi(page, mocks)
  await page.goto('/fa-report?ff=mobile')

  await expect(page.getByRole('heading', { name: 'Undrafted Report', level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Undrafted Rankings', exact: true }).getByRole('searchbox')).toHaveCount(0)
  const rankings = page.getByRole(mobile ? 'list' : 'table', { name: 'Undrafted player rankings' })
  await expect(rankings).toBeVisible()
  const firstPlayer = rankings.getByRole('link').first()
  await expect(firstPlayer).toHaveAttribute('href', mobile ? /\bplayer=\d+/ : /^\/player\/\d+$/)
  const headshot = firstPlayer.locator('img')
  await expect(headshot).toHaveAttribute('src', /\/headshots\/nba\/.*\.png/)
  await headshot.scrollIntoViewIfNeeded()
  await expect.poll(() => headshot.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect(rankings.getByText('My team', { exact: true }).first()).toBeVisible()
  await expect(rankings.getByText('Waiver claim', { exact: !mobile }).first()).toBeVisible()
  const since = rankings.getByRole('definition').filter({ hasText: '#64' }).first()
  await since.scrollIntoViewIfNeeded()
  await expect(since).toBeVisible()
  await expectNoHorizontalScroll(page)

  await page.getByRole('button', { name: /^Available/ }).click()
  await expect(rankings.getByText('Rostered', { exact: true })).toHaveCount(0)
  await expect(rankings.getByText('Waivers', { exact: true }).first()).toBeVisible()
  await expect(rankings.getByText('Free agent', { exact: true }).first()).toBeVisible()

  const allPlayers = page.getByRole('button', { name: /^All \d+/ })
  await allPlayers.click()
  await expect(allPlayers).toHaveAttribute('aria-pressed', 'true')

  const expectRankOrder = async () => {
    const ranks = (await rankings.locator('.far-rank').allTextContents()).map(text => Number(text.split('#')[1]))
    expect(ranks.length).toBeGreaterThan(1)
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
  }
  await expectRankOrder()
  await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveCount(0)
  await expect(rankings.getByRole('button')).toHaveCount(0)

  const pickupTeam = page.getByRole('combobox', { name: 'Pickup team' })
  const pickupType = page.getByRole('combobox', { name: 'Pickup type' })
  const secondTeam = mocks['/league/activity'].teams.find(team => team.team_id === 2)!

  await pickupType.selectOption('waiver')
  await expect(rankings.getByText('Waiver claim', { exact: !mobile }).first()).toBeVisible()
  await expect(rankings.getByText('Free-agent add', { exact: !mobile })).toHaveCount(0)
  await pickupTeam.selectOption(String(secondTeam.team_id))
  await expect(rankings.locator('.far-pickup-team').first()).toHaveText(secondTeam.name)
  const teamCount = await rankings.getByRole('link').count()
  await expect(rankings.getByText(secondTeam.name, { exact: true })).toHaveCount(teamCount)
  await expect(rankings.getByText('Waiver claim', { exact: !mobile })).toHaveCount(teamCount)
  await expectRankOrder()

  await pickupType.selectOption('add')
  await expect(rankings.getByText('Free-agent add', { exact: !mobile }).first()).toBeVisible()
  await expect(rankings.getByText('Waiver claim', { exact: !mobile })).toHaveCount(0)
  await expect(rankings.getByText(secondTeam.name, { exact: true })).toHaveCount(await rankings.getByRole('link').count())
  await page.getByRole('button', { name: /^Rostered/ }).click()
  await pickupTeam.selectOption('3')
  await expect(page.getByRole('heading', { name: 'No players match' })).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(pickupTeam).toHaveValue('')
  await expect(pickupType).toHaveValue('all')
  await expect(allPlayers).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('radio', { name: 'Totals' }).click()
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Totals' })).toBeChecked()
  await expect(rankings.getByRole('link').first()).toBeVisible()
  await expectRankOrder()
})

test('FA rankings remain usable when the pickup feed is unavailable', async ({ page }) => {
  await mockApi(page, { ...faMocks(), '/league/activity': null })
  await page.goto('/fa-report?ff=mobile')
  await expect(page.getByText(/^Pickup history is unavailable/)).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Pickup team' })).toBeDisabled()
  await expect(page.getByRole('combobox', { name: 'Pickup type' })).toBeDisabled()
  const rankings = page.getByRole(isMobile(page) ? 'list' : 'table', { name: 'Undrafted player rankings' })
  await expect(rankings.getByRole('link').first()).toBeVisible()
  await expect(rankings.getByText('My team', { exact: true })).toHaveCount(0)
})
