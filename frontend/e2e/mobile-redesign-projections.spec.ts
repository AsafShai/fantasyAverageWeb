import type { Page, Route } from '@playwright/test'
import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { mockApi, fixture } from './support/mockApi'

// Step 5 of the mobile redesign: Projections on a phone (one card per player).

const base = fixture<Record<string, unknown>[]>('matchups')[0]

function line(pts: number, min: number) {
  const k = min / 34
  return {
    pts, reb: 8 * k, ast: 7.4 * k, three_pm: 3.8 * k, stl: 1.8 * k, blk: 0.6 * k,
    fgm: 10.2 * k, fga: 22.3 * k, fg_pct: 0.458, ftm: 8.4 * k, fta: 9.6 * k, ft_pct: 0.873,
  }
}

const PLAYERS: [string, string, string, boolean, number, number, 'green' | 'amber' | 'red', string | null][] = [
  ['Luka Doncic', 'LAL', 'POR', true, 32.6, 36, 'green', null],
  ['Cooper Flagg', 'DAL', 'UTA', true, 30.6, 38, 'green', null],
  ['Victor Wembanyama', 'SAS', 'SAC', false, 28.1, 33, 'amber', 'Questionable'],
  ['Jalen Brunson', 'NYK', 'BOS', true, 26.9, 35, 'green', null],
  ['Tyrese Haliburton', 'IND', 'MIA', false, 19.2, 31, 'amber', null],
  ['Rookie Guy', 'CHA', 'ORL', true, 0, 0, 'red', null],
]

const MATCHUPS = PLAYERS.map(([player_name, pro_team, opponent, is_home, pts, min, status, injury_status]) => ({
  ...base,
  player_name, pro_team, opponent, is_home, injury_status,
  game_date: '2026-10-21',
  projection: {
    default_minutes: min,
    status,
    reason: status === 'amber' ? 'Minutes uncertain (role change)' : status === 'red' ? 'Fewer than 5 games in the store' : '',
    stats: status === 'red' ? null : line(pts, min),
  },
}))

const PLAYER_LIST = {
  players: PLAYERS.map(([player_name, pro_team], i) => ({
    player_name, pro_team, player_id: 1000 + i, team_id: i % 2 ? 2 : 0, status: i % 2 ? 'ONTEAM' : 'FREEAGENT',
    positions: ['PG'], stats: {},
  })),
  total_count: PLAYERS.length,
}

/** One team with a full rotation, for the "who plays" list. */
const ROTATION: [string, number, string | null][] = [
  ['Jayson Tatum', 36, null], ['Derrick White', 32, null], ['Paul George', 31, 'Questionable'], ['Payton Pritchard', 30, null],
  ['Neemias Queta', 24, null], ['Baylor Scheierman', 24, 'Probable'], ['Mitchell Robinson', 22, 'Out'], ['Sam Hauser', 20, 'Doubtful'],
  ['Jordan Walsh', 17, null],
]
const BOSTON = ROTATION.map(([player_name, min, injury_status]) => {
  const out = injury_status === 'Out' || injury_status === 'Doubtful'
  return {
    ...base, player_name, pro_team: 'BOS', opponent: 'NYK', is_home: true, injury_status,
    injury_source: injury_status ? 'report' : null, game_date: '2026-10-21',
    projection: {
      default_minutes: out ? 0 : min, base_minutes: min, significant: true, counted_out: out, out_teammates: [],
      status: 'green', reason: '', stats: line(min * 0.8, min),
    },
  }
})

async function openWhoPlays(page: Page) {
  await openProjections(page, BOSTON)
  const tatum = isMobile(page)
    ? page.getByTestId('projection-card').filter({ hasText: 'Jayson Tatum' })
    : page.getByRole('row', { name: /Jayson Tatum/ })
  await tatum.getByRole('button', { name: /^Who plays for BOS/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Who plays · BOS' })
  await expect(sheet).toContainText('Jayson Tatum:')
  await expect(sheet).toContainText('default now 36.0 min')
  const list = sheet.getByRole('list', { name: 'Teammates' })
  const names = () => list.getByRole('switch').evaluateAll(els => els.map(el => el.getAttribute('aria-label')!.replace(' plays', '')))
  return { sheet, list, names }
}

const BY_MINUTES = ['Derrick White', 'Paul George', 'Payton Pritchard', 'Baylor Scheierman', 'Neemias Queta', 'Mitchell Robinson', 'Sam Hauser', 'Jordan Walsh']
const BY_STATUS = ['Mitchell Robinson', 'Sam Hauser', 'Paul George', 'Baylor Scheierman', 'Derrick White', 'Payton Pritchard', 'Neemias Queta', 'Jordan Walsh']

async function openProjections(page: Page, matchups: unknown[] = MATCHUPS) {
  let predicted = 0
  await mockApi(page, {
    '/matchups/today': matchups,
    '/players/': PLAYER_LIST,
    '/projections/predict': async (route: Route) => {
      predicted += 1
      const body = route.request().postDataJSON() as { minutes: number; player_name: string }
      await route.fulfill({ json: { stats: line(body.minutes, body.minutes) } })
    },
  })
  await page.route('https://a.espncdn.com/**', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="navy"/></svg>',
  }))
  await page.goto('/projections?ff=mobile')
  await expect(page.getByRole('heading', { name: 'Projections' })).toBeVisible()
  return { predictedCount: () => predicted }
}

/** MR_SHOTS=<dir>: save phone-screen captures down the page for the PR (not run in CI). */
async function shots(page: Page, name: string) {
  const dir = process.env.MR_SHOTS
  if (!dir) return
  await page.evaluate(() => document.fonts.ready)
  const height = await page.evaluate(() => document.documentElement.scrollHeight)
  for (let i = 0, y = 0; y < height; i += 1, y += 640) {
    await page.evaluate((top) => window.scrollTo(0, top), y)
    await page.waitForTimeout(150)
    await page.screenshot({ path: `${dir}/${name}-${i}.png` })
  }
}

test('desktop: Projections keeps the table with the flag on', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await openProjections(page)
  await expect(page.getByRole('group', { name: /Minutes for / }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reset to default minutes', exact: true })).toHaveCount(0)
  const table = page.getByRole('table', { name: 'Projections' })
  await expect(table.getByRole('columnheader', { name: 'Z-score' })).toHaveAttribute('aria-sort', 'descending')
  const lukaZ = Number((await table.getByRole('row', { name: /Luka Doncic/ }).locator('td').nth(2).innerText()).replace('−', '-'))
  const haliZ = Number((await table.getByRole('row', { name: /Tyrese Haliburton/ }).locator('td').nth(2).innerText()).replace('−', '-'))
  expect(lukaZ).toBeGreaterThan(haliZ)
  await table.getByRole('row', { name: /Luka Doncic/ }).getByRole('button', { name: /Luka Doncic z-score/ }).click()
  const breakdown = page.getByRole('dialog', { name: 'Luka Doncic' })
  await expect(breakdown).toContainText('This projection vs the season average')
  await expect(breakdown).toContainText('PTS')
  await expect(breakdown).toContainText('league avg')
  await page.keyboard.press('Escape')
  await expect(breakdown).toHaveCount(0)
  await expect(table.getByRole('row', { name: /Luka Doncic/ }).locator('[title^="PTS"]')).toHaveAttribute('data-z-heat', 'above')
  await expect(table.getByRole('row', { name: /Tyrese Haliburton/ }).locator('[title^="PTS"]')).toHaveAttribute('data-z-heat', 'below')
  const luka = table.getByRole('row', { name: /Luka Doncic/ })
  await luka.getByRole('button', { name: 'More minutes for Luka Doncic' }).click()
  await expect(luka.getByRole('group', { name: 'Minutes for Luka Doncic' })).toHaveAttribute('data-adjusted', 'true')
  await expect(luka).toContainText('Edited')
  await expect(page.getByRole('button', { name: 'Reset to default minutes', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Reset to default minutes', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Reset to default minutes', exact: true })).toHaveCount(0)
  await expect(luka.getByRole('group', { name: 'Minutes for Luka Doncic' })).not.toHaveAttribute('data-adjusted', 'true')
  await page.getByRole('button', { name: 'NBA team' }).click()
  await page.getByRole('searchbox', { name: 'Search NBA team' }).fill('mavs')
  await expect(page.getByRole('option', { name: /Dallas Mavericks/ })).toBeVisible()
  await expect(page.getByRole('option', { name: /Los Angeles Lakers/ })).toHaveCount(0)
  await page.getByRole('searchbox', { name: 'Search NBA team' }).press('Enter')
  await expect(table.getByRole('row', { name: /Cooper Flagg/ })).toBeVisible()
  await expect(table.getByRole('row', { name: /Luka Doncic/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await page.getByRole('button', { name: 'Slate' }).click()
  const calendar = page.getByRole('dialog', { name: 'Choose a slate' })
  await expect(calendar).toBeVisible()
  await expect(calendar.getByRole('button', { name: 'October 22, 2026' })).toBeDisabled()
  await expect(calendar.getByRole('button', { name: 'October 21, 2026, live' })).toBeEnabled()
  await calendar.getByRole('button', { name: 'October 23, 2026' }).click()
  await expect(page.getByText('Slate of 2026-10-23')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Slate' })).toContainText('Oct 23')
})

test('desktop: NBA and fantasy team filters take several teams', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await openProjections(page)
  const rows = page.getByRole('table', { name: 'Projections' }).getByRole('rowheader')
  await expect(rows).toHaveCount(6)

  const nba = page.getByRole('button', { name: /^NBA team:/ })
  await nba.click()
  const nbaList = page.getByRole('listbox', { name: 'NBA team' })
  await nbaList.getByRole('option', { name: /Dallas Mavericks/ }).click()
  await nbaList.getByRole('option', { name: /Los Angeles Lakers/ }).click()
  await expect(nbaList.getByRole('option', { selected: true })).toHaveCount(2)
  await expect(nba).toHaveText('2 NBA teams')
  await expect(rows).toHaveCount(2)
  // Enter picks the first match and leaves the list open for the next one.
  const search = page.getByRole('searchbox', { name: 'Search NBA team' })
  await search.fill('knicks')
  await search.press('Enter')
  await expect(search).toHaveValue('')
  await expect(rows).toHaveCount(3)
  await search.press('Enter')
  await expect(rows).toHaveCount(3)
  await nbaList.getByRole('option', { name: /Los Angeles Lakers/ }).click()
  await expect(rows).toHaveCount(2)
  // The list hangs below a table this short; the page must not cut it off.
  await expect(nbaList.getByRole('option').last()).toBeInViewport({ ratio: 1 })
  if (process.env.MR_SHOTS) await page.screenshot({ path: `${process.env.MR_SHOTS}/projections-nba-menu.png` })
  await page.keyboard.press('Escape')

  // Both filters apply together: Flagg and Brunson are on Second Team.
  await page.getByRole('button', { name: 'All Fantasy Teams' }).click()
  const fantasyList = page.getByRole('listbox', { name: 'Fantasy teams' })
  await fantasyList.getByRole('option', { name: 'Free Agents / Waivers' }).click()
  await expect(rows).toHaveCount(0)
  await fantasyList.getByRole('option', { name: 'Second Team' }).click()
  await expect(rows).toHaveCount(2)
  if (process.env.MR_SHOTS) await page.screenshot({ path: `${process.env.MR_SHOTS}/projections-fantasy-menu.png` })
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Clear NBA teams' }).click()
  await expect(rows).toHaveCount(6)
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByRole('button', { name: 'All Fantasy Teams' })).toBeVisible()
})

test('desktop: the fantasy filter starts on My Team, and other teams add to it', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await page.addInitScript(() => localStorage.setItem('fw:myTeam.id', '2'))
  await openProjections(page)
  const rows = page.getByRole('table', { name: 'Projections' }).getByRole('rowheader')
  await expect(rows).toHaveCount(3)
  await page.getByRole('button', { name: 'Second Team (My Team)' }).click()
  await page.getByRole('option', { name: 'Free Agents / Waivers' }).click()
  await expect(rows).toHaveCount(6)
  await page.getByRole('option', { name: 'All Fantasy Teams' }).click()
  await expect(page.getByRole('option', { name: 'All Fantasy Teams' })).toHaveAttribute('aria-selected', 'true')
  await expect(rows).toHaveCount(6)
})

test('desktop: who plays lists the teammates only, sorted by minutes or injury status', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  const { sheet, list, names } = await openWhoPlays(page)
  expect(await names()).toEqual(BY_MINUTES)
  expect(await list.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true)
  if (process.env.MR_SHOTS) await page.screenshot({ path: `${process.env.MR_SHOTS}/lineup-desktop.png` })
  await sheet.getByRole('group', { name: 'Sort teammates by' }).getByRole('button', { name: 'Injury status' }).click()
  await expect.poll(names).toEqual(BY_STATUS)
  if (process.env.MR_SHOTS) await page.screenshot({ path: `${process.env.MR_SHOTS}/lineup-desktop-status.png` })
})

test.describe('phone Projections', () => {
  test.skip(({ page }) => !isMobile(page), 'phone only')

  test('one card per player, sorted by Z, nothing lost', async ({ page }) => {
    await openProjections(page)
    const names = page.getByTestId('projection-card').getByRole('link')
    await expect(names).toHaveText(['Cooper Flagg', 'Luka Doncic', 'Jalen Brunson', 'Victor Wembanyama', 'Tyrese Haliburton', 'Rookie Guy'])
    await expect(page.getByText('6 players')).toBeVisible()
    await expect(page.getByText('Slate')).toBeVisible()
    await page.getByRole('button', { name: 'Slate' }).click()
    const calendar = page.getByRole('dialog', { name: 'Slate' })
    await expect(calendar.getByRole('button', { name: 'October 22, 2026' })).toBeDisabled()
    await calendar.getByRole('button', { name: 'October 23, 2026' }).click()
    await expect(page.getByText('Slate of 2026-10-23')).toBeVisible()
    await expect(page.getByRole('switch', { name: 'Integer projections' })).toBeChecked()
    const luka = page.getByTestId('projection-card').filter({ hasText: 'Luka Doncic' })
    await expect(luka).toContainText('LAL')
    await expect(luka).toContainText('POR')
    await expect(luka.getByRole('group', { name: 'Minutes for Luka Doncic' })).toContainText('36')
    await expect(luka).toContainText('PTS33')
    await expect(luka.getByRole('button', { name: /Luka Doncic z-score/ })).toBeVisible()
    await luka.getByRole('button', { name: /Luka Doncic z-score/ }).click()
    const breakdown = page.getByRole('dialog', { name: 'Luka Doncic' })
    await expect(breakdown).toContainText('This projection vs the season average')
    await expect(breakdown).toContainText('PTS')
    await page.getByRole('button', { name: 'Close Luka Doncic' }).click()
    await expect(breakdown).toHaveCount(0)
    await expect(page.getByTestId('projection-card').nth(3)).toContainText('Questionable')
    await expect(page.getByTestId('projection-card').nth(3)).toContainText('Minutes uncertain (role change)')
    await expect(page.getByTestId('projection-card').last()).toContainText('not enough data')
    await expect(page.getByRole('button', { name: '↺ Reset to default minutes' })).toHaveCount(0)
    await expectNoHorizontalScroll(page)
    await shots(page, 'projections-light')
  })

  test('made/attempts stay in the tile; stats use z-score heat', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    await openProjections(page)
    const luka = page.getByTestId('projection-card').filter({ hasText: 'Luka Doncic' })
    const hali = page.getByTestId('projection-card').filter({ hasText: 'Tyrese Haliburton' })
    const fg = luka.locator('dt', { hasText: /^FG%$/ }).locator('..')
    await expect(fg.locator('small')).toHaveText(/\d+\/\d+/)
    expect(await fg.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    expect(await fg.locator('small').evaluate(el => el.getBoundingClientRect().right <= el.parentElement!.parentElement!.getBoundingClientRect().right + 1)).toBe(true)
    await expect(luka.locator('dt', { hasText: /^PTS$/ }).locator('..')).toHaveAttribute('data-z-heat', 'above')
    await expect(hali.locator('dt', { hasText: /^PTS$/ }).locator('..')).toHaveAttribute('data-z-heat', 'below')
    const integerZ = await luka.locator('dt', { hasText: /^PTS$/ }).locator('..').getAttribute('title')
    await page.getByRole('switch', { name: 'Integer projections' }).click()
    await expect(page.getByRole('switch', { name: 'Integer projections' })).not.toBeChecked()
    await expect.poll(async () => luka.locator('dt', { hasText: /^PTS$/ }).locator('..').getAttribute('title')).not.toBe(integerZ)
    await expectNoHorizontalScroll(page)
  })

  test('sort chips reorder the cards', async ({ page }) => {
    await openProjections(page)
    await page.getByRole('group', { name: 'Sort by' }).getByRole('button', { name: 'PTS' }).click()
    await expect(page.getByTestId('projection-card').first().getByRole('link')).toHaveText('Luka Doncic')
  })

  test('minutes stepper re-predicts; Reset to default minutes puts every card back', async ({ page }) => {
    const api = await openProjections(page)
    const luka = page.getByTestId('projection-card').filter({ hasText: 'Luka Doncic' })
    await expect(page.getByRole('button', { name: '↺ Reset to default minutes' })).toHaveCount(0)
    await luka.getByRole('button', { name: 'More minutes for Luka Doncic' }).click()
    await expect(luka.getByRole('group', { name: 'Minutes for Luka Doncic' })).toContainText('37')
    await expect(luka.getByRole('group', { name: 'Minutes for Luka Doncic' })).toHaveAttribute('data-adjusted', 'true')
    await expect(luka).toContainText('Edited')
    await expect.poll(api.predictedCount).toBe(1)
    await expect(luka).toContainText('PTS37')
    await page.getByRole('button', { name: '↺ Reset to default minutes' }).click()
    await expect(page.getByRole('button', { name: '↺ Reset to default minutes' })).toHaveCount(0)
    await expect(luka.getByRole('group', { name: 'Minutes for Luka Doncic' })).toContainText('36')
    await expect(luka).toContainText('PTS33')
  })

  test('filters sheet: NBA team, closed by back', async ({ page }) => {
    await openProjections(page)
    await page.getByRole('button', { name: 'Filters' }).click()
    const sheet = page.getByRole('dialog', { name: 'Filters' })
    await sheet.getByRole('group', { name: 'NBA team' }).getByRole('button', { name: 'Dallas Mavericks' }).click()
    if (process.env.MR_SHOTS) await page.screenshot({ path: `${process.env.MR_SHOTS}/projections-filters.png` })
    await page.goBack()
    await expect(sheet).toHaveCount(0)
    await expect(page.getByTestId('projection-card')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Remove filter Dallas Mavericks' })).toBeVisible()
  })

  test('filters sheet: several NBA and fantasy teams, each with its own chip', async ({ page }) => {
    await openProjections(page)
    const cards = page.getByTestId('projection-card')
    await page.getByRole('button', { name: 'Filters' }).click()
    const sheet = page.getByRole('dialog', { name: 'Filters' })
    const nba = sheet.getByRole('group', { name: 'NBA team', exact: true }).last()
    await nba.getByRole('button', { name: 'Dallas Mavericks' }).click()
    await nba.getByRole('button', { name: 'Los Angeles Lakers' }).click()
    await nba.getByRole('button', { name: 'New York Knicks' }).click()
    await expect(nba.getByRole('button', { name: 'All NBA Teams' })).toHaveAttribute('aria-pressed', 'false')
    if (process.env.MR_SHOTS) await page.screenshot({ path: `${process.env.MR_SHOTS}/projections-filters-multi.png` })
    await sheet.getByRole('button', { name: 'Second Team' }).click()
    await sheet.getByRole('button', { name: 'Show results' }).click()
    await expect(cards).toHaveCount(2)
    await expect(page.getByRole('button', { name: 'Filters (4 active)' })).toBeVisible()
    if (process.env.MR_SHOTS) await page.screenshot({ path: `${process.env.MR_SHOTS}/projections-chips-multi.png` })
    await page.getByRole('button', { name: 'Remove filter Second Team' }).click()
    await expect(cards).toHaveCount(3)
    await page.getByRole('button', { name: 'Remove filter Dallas Mavericks' }).click()
    await expect(cards).toHaveCount(2)
    await expectNoHorizontalScroll(page)
    await page.getByRole('button', { name: 'Filters (2 active)' }).click()
    await sheet.getByRole('button', { name: 'Reset' }).click()
    await sheet.getByRole('button', { name: 'Show results' }).click()
    await expect(cards).toHaveCount(6)
  })

  test('who plays: a short sheet, teammates only, sorted by minutes or injury status', async ({ page }) => {
    const { sheet, list, names } = await openWhoPlays(page)
    expect(await names()).toEqual(BY_MINUTES)
    // The list scrolls inside a sheet that leaves the page in view.
    expect(await list.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true)
    expect((await sheet.boundingBox())!.height).toBeLessThan(page.viewportSize()!.height * 0.7)
    if (process.env.MR_SHOTS) await page.screenshot({ path: `${process.env.MR_SHOTS}/lineup-phone.png` })
    await list.evaluate(el => el.scrollTo(0, el.scrollHeight))
    await sheet.getByRole('radiogroup', { name: 'Sort teammates by' }).getByRole('radio', { name: 'Injury status' }).click()
    await expect.poll(names).toEqual(BY_STATUS)
    expect(await list.evaluate(el => el.scrollTop)).toBe(0)
    if (process.env.MR_SHOTS) await page.screenshot({ path: `${process.env.MR_SHOTS}/lineup-phone-status.png` })
  })

  test('player name opens the player sheet', async ({ page }) => {
    await openProjections(page)
    await page.getByRole('link', { name: 'Luka Doncic' }).click()
    await expect(page).toHaveURL(/player=1000/)
  })

  test('dark mode', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
    await openProjections(page)
    await expectNoHorizontalScroll(page)
    await shots(page, 'projections-dark')
  })
})
