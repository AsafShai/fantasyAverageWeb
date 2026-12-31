import { readFile } from 'node:fs/promises'
import type { Route } from '@playwright/test'
import type { WithWithoutTeamSeason } from '../src/types/withWithout'
import { mockApi } from './support/mockApi'
import { expect, expectNoHorizontalScroll, isMobile, test } from './support/test'

const line = (pts: number) => [22 + pts / 3, pts, 5, 3, 1, 1, 2, 5, 10, 2, 2, 12 + pts / 2]
const rankStats = (pts: number) => ({
  gp: 10, minutes: 260, pts, reb: pts / 4, ast: pts / 6, stl: pts / 15, blk: pts / 20,
  fgm: pts / 2.5, fga: 150, ftm: pts / 8, fta: 40, fg_percentage: pts / 375,
  ft_percentage: pts / 320, three_pm: pts / 8,
})
const owner = { team_id: 9, name: 'My Fantasy Team', abbrev: 'MYT' }
const season: WithWithoutTeamSeason = {
  team_id: 11, abbr: 'IND', name: 'Indiana Pacers', season: '2026-27',
  categories: ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'], reverse_categories: [],
  line_fields: ['MIN', 'PTS', 'REB', 'AST', 'STL', 'BLK', '3PM', 'FGM', 'FGA', 'FTM', 'FTA', 'USG%'],
  games: Array.from({ length: 7 }, (_, i) => ({
    game_id: `g${i}`, date: `2026-10-${22 + i}`, opp: 'BOS', home: i % 2 === 0, result: i === 1 ? 'L 112-104' : 'W 110-100',
  })),
  players: [
    { player_id: 101, name: 'Tyrese Haliburton', pos: 'G', two_way: false, approx: false, owner: null, out_today: { status: 'Out', note: 'Left hamstring strain' }, lines: [line(22), 0, line(22), 0, line(22), 0, line(22)] },
    { player_id: 102, name: 'Braden Smith', pos: 'G', two_way: true, approx: false, owner: null, out_today: null, lines: [line(8), line(8), line(8), 0, 0, 0, null] },
    { player_id: 103, name: 'Andrew Nembhard', pos: 'G', two_way: false, approx: false, owner: null, out_today: null, lines: [10, 20, 10, 20, 10, 20, 10].map(line) },
    { player_id: 104, name: 'Obi Toppin', pos: 'PF', two_way: false, approx: false, owner, out_today: null, lines: [16, 12, 16, 12, 16, 12, 16].map(line) },
  ],
}

test('with/without supports a complete comparison on cards and in the scrollable table', async ({ page }, testInfo) => {
  const mobile = isMobile(page)
  await page.addInitScript(dark => {
    localStorage.setItem('fw:myTeam.id', '9')
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, mobile)
  await mockApi(page, {
    '/players/': { players: [
      { player_id: 101, player_name: 'Tyrese Haliburton', positions: [], team_id: 0, stats: rankStats(250) },
      { player_id: 102, player_name: 'Braden Smith', positions: ['PG'], team_id: 0, stats: rankStats(100) },
      { player_id: 103, player_name: 'Andrew Nembhard', positions: ['PG', 'SG'], team_id: 0, stats: rankStats(150) },
    ], total_count: 3, has_more: false, limit: 1200, page: 1 },
    '/teams/': [{ ...owner, team_name: owner.name }],
    '/nba/with-without/teams': { teams: [
      { team_id: 11, abbr: 'IND', name: 'Indiana Pacers', has_out_today: true },
      { team_id: 2, abbr: 'BOS', name: 'Boston Celtics', has_out_today: false },
    ] },
    '/nba/with-without/11': season,
    '/injuries/badges': (route: Route) => {
      const includeAvailable = new URL(route.request().url()).searchParams.get('include_available') === 'true'
      const badges = [
        { player: 'Tyrese Haliburton', team: season.name, status: 'Out', source: 'report', injury: 'Left hamstring strain' },
        { player: 'Braden Smith', team: season.name, status: 'Questionable', source: 'report', injury: 'Ankle soreness' },
        { player: 'Andrew Nembhard', team: season.name, status: 'Available', source: 'report', injury: 'Injury management' },
      ]
      return route.fulfill({ json: { date: '2026-10-28', badges: badges.filter(badge => includeAvailable || badge.status !== 'Available') } })
    },
  })
  await page.route('https://a.espncdn.com/**', route => {
    const url = decodeURIComponent(route.request().url())
    return url.includes('/102.png') ? route.fulfill({ status: 404 }) : route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><circle cx="24" cy="24" r="20" fill="#637b9b"/></svg>',
    })
  })
  await page.goto(`/with-without${mobile ? '?ff=mobile' : ''}`)
  const title = page.getByRole('heading', { name: 'With / Without', level: 1 })
  await expect(title).toBeVisible()
  await expect(title).toHaveCSS('font-size', mobile ? '20px' : '24px')
  await expect(title).toHaveCSS('font-weight', '700')
  await expect(page.getByText('Pick an NBA team to start')).toBeVisible()

  const teamButton = page.getByRole('button', { name: /Pick an NBA team/ })
  await teamButton.click()
  const teamSearch = page.getByRole('searchbox', { name: 'Search NBA teams' })
  await expect(teamSearch).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await teamSearch.fill('pacers')
  const teamOptions = page.getByRole('listbox', { name: 'NBA teams' }).getByRole('option')
  await expect(teamOptions).toHaveCount(1)
  await page.getByRole('button', { name: 'Clear team search' }).click()
  await expect(teamSearch).toHaveValue('')
  await expect(teamSearch).toBeFocused()
  await expect(teamOptions).toHaveCount(2)
  await teamSearch.fill('pacers')
  if (mobile) {
    await teamOptions.first().click()
  } else {
    await teamSearch.press('ArrowDown')
    await expect(teamOptions.first()).toBeFocused()
    await page.keyboard.press('Enter')
  }
  const picker = page.getByRole('searchbox', { name: 'Search players', exact: true })
  await expect(picker).toBeVisible()
  await expect(picker).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  const setup = page.getByRole('region', { name: 'Set up comparison' })
  await expect(setup.getByRole('heading', { name: 'Out 1', exact: true })).toBeVisible()
  await expect(setup.getByRole('heading', { name: 'Previous absences 1', exact: true })).toBeVisible()
  await expect(setup.getByText('Andrew Nembhard', { exact: true })).toHaveCount(0)
  await expectNoHorizontalScroll(page)
  const firstPick = page.getByRole('button', { name: /Tyrese Haliburton.*Missed 3/ })
  await expect(firstPick).not.toContainText('Left hamstring strain')
  await expect(firstPick.getByText('G', { exact: true })).toHaveCount(0)
  await expect(firstPick.getByText('Out', { exact: true })).toHaveAttribute('title', 'Out\nNBA report')
  await expect(firstPick.locator('img')).toHaveAttribute('src', /headshots\/nba\/players\/full\/101\.png/)
  await expect(firstPick.locator('img').locator('..')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(firstPick.locator('img').locator('..')).toHaveCSS('border-top-width', '0px')
  const smithPick = page.getByRole('button', { name: /Braden Smith/ })
  await expect(smithPick.getByText('BS', { exact: true })).toBeVisible()
  await expect(smithPick.getByText('PG', { exact: true })).toBeVisible()
  await picker.fill('tyrese')
  await expect(page.getByRole('button', { name: /Braden Smith/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear player search' }).click()
  await expect(picker).toHaveValue('')
  await expect(picker).toBeFocused()
  await expect(page.getByRole('button', { name: /Braden Smith/ })).toBeVisible()
  await firstPick.click()

  const split = page.getByRole('region', { name: 'Game split' })
  const count = (kind: string) => split.locator(`.ww-cohort[data-tone="${kind}"] strong`)
  await expect(count('with')).toHaveText('4')
  await expect(count('without')).toHaveText('3')
  await expectNoHorizontalScroll(page)

  const results = page.getByRole('region', { name: 'Teammate impact' })
  const andrew = results.getByRole('article', { name: 'Andrew Nembhard' })
  await expect(andrew.locator('img')).toHaveAttribute('src', /headshots\/nba\/players\/full\/103\.png/)
  await expect(andrew.getByText('PG/SG · Free agent', { exact: true })).toBeVisible()
  await expect(andrew.getByText('+10.0', { exact: true })).toBeVisible()
  await expect(andrew).toHaveCSS('background-color', mobile ? 'rgb(31, 41, 55)' : 'rgb(255, 255, 255)')
  const statRows = await andrew.locator('.ww-player-stats > div').evaluateAll(cells => {
    const rows = new Map<number, number>()
    for (const cell of cells) {
      const top = cell.getBoundingClientRect().top
      rows.set(top, (rows.get(top) ?? 0) + 1)
    }
    return [...rows.values()]
  })
  expect(statRows).toEqual(mobile ? [4, 4, 2] : [5, 5])
  await results.getByRole('group', { name: 'Stat cells' }).getByRole('button', { name: 'Without' }).click()
  await expect(andrew.getByText('20.0', { exact: true })).toBeVisible()
  await results.getByRole('combobox', { name: 'Sort by' }).selectOption('PTS')
  await expect(results.getByRole('article').first()).toHaveAttribute('aria-label', 'Andrew Nembhard')
  await results.getByRole('button', { name: 'My team', exact: true }).click()
  await expect(results.getByRole('article', { name: 'Obi Toppin' })).toBeVisible()
  await expect(andrew).toHaveCount(0)
  await results.getByRole('button', { name: 'Free agents' }).click()
  await expect(andrew).toBeVisible()
  await expect(results.getByRole('article', { name: 'Obi Toppin' })).toHaveCount(0)
  await results.getByRole('button', { name: 'Free agents' }).click()
  const positions = results.getByRole('group', { name: 'Position' })
  await positions.getByRole('button', { name: 'PF', exact: true }).click()
  await expect(results.getByRole('article', { name: 'Obi Toppin' })).toBeVisible()
  await expect(andrew).toHaveCount(0)
  await page.getByRole('button', { name: 'Add player' }).click()
  await expect(page.getByRole('button', { name: /Braden Smith/ })).toBeVisible()
  await page.getByRole('button', { name: 'Close player picker' }).click()
  await positions.getByRole('button', { name: 'PG', exact: true }).click()
  await expect(andrew).toBeVisible()
  await expect(results.getByRole('article', { name: 'Obi Toppin' })).toBeVisible()
  await positions.getByRole('button', { name: 'PF', exact: true }).click()
  await positions.getByRole('button', { name: 'PG', exact: true }).click()
  const cards = results.getByRole('article')
  const [first, second] = await Promise.all([cards.nth(0).boundingBox(), cards.nth(1).boundingBox()])
  if (mobile) {
    expect(second!.y).toBeGreaterThanOrEqual(first!.y + first!.height)
  } else {
    expect(second!.y).toBe(first!.y)
    expect(second!.x).toBeGreaterThanOrEqual(first!.x + first!.width)
  }

  await page.getByRole('button', { name: 'Add player' }).click()
  await page.getByRole('button', { name: /Braden Smith.*Questionable.*Missed 3/ }).click()
  await expect(setup.getByText('Questionable', { exact: true })).toBeVisible()
  await expect(count('without')).toHaveText('2')
  await expect(count('unused')).toHaveText('3')
  await page.getByRole('button', { name: 'Either sat' }).click()
  await expect(count('without')).toHaveText('4')
  await expect(count('unused')).toHaveText('1')
  await split.getByRole('button', { name: 'View games' }).click()
  const gameRows = split.getByRole('list', { name: 'Games in this comparison' }).getByRole('listitem')
  const opener = gameRows.first()
  await expect(opener.locator('.ww-team-mark')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(opener.getByText('110–100', { exact: true })).toBeVisible()
  await expect(opener.locator('.ww-game-decision')).toHaveAttribute('data-tone', 'positive')
  await expect(opener.locator('.ww-matchup').getByText('With', { exact: true })).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(gameRows.nth(1).locator('.ww-game-decision')).toHaveAttribute('data-tone', 'negative')
  await expect(gameRows.nth(1).getByText('112–104', { exact: true })).toBeVisible()
  await expect(gameRows.nth(1).locator('.ww-matchup').getByText('Without', { exact: true })).toBeVisible()
  const [firstGame, secondGame] = await Promise.all([opener.boundingBox(), gameRows.nth(1).boundingBox()])
  if (mobile) {
    expect(secondGame!.x).toBeCloseTo(firstGame!.x)
    expect(secondGame!.y).toBeGreaterThanOrEqual(firstGame!.y + firstGame!.height)
  } else {
    expect(secondGame!.y).toBeCloseTo(firstGame!.y)
    expect(secondGame!.x).toBeGreaterThan(firstGame!.x + firstGame!.width)
    const [team, score] = await Promise.all([
      opener.locator('.ww-matchup-info strong').boundingBox(),
      opener.locator('.ww-game-score').boundingBox(),
    ])
    expect(score!.x - team!.x - team!.width).toBeLessThan(90)
  }
  await expectNoHorizontalScroll(page)
  const finalGame = split.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Box score for Oct 28 vs BOS' }) })
  await finalGame.locator('summary').click()
  await expect(finalGame.getByText('Off team', { exact: true })).toBeVisible()
  await expect(finalGame.getByRole('link')).toHaveAttribute('href', '/box-scores?date=2026-10-28&game=g6')
  await split.getByRole('button', { name: 'Hide games' }).click()

  await results.getByRole('button', { name: 'Table', exact: true }).click()
  const scroller = results.getByRole('region', { name: 'Teammate comparison table' })
  const table = scroller.getByRole('table')
  await table.getByRole('button', { name: 'Player', exact: true }).click()
  await expect(table.getByRole('columnheader', { name: 'Player' })).toHaveAttribute('aria-sort', 'ascending')
  const firstRow = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: /Andrew Nembhard/ }) })
  await expect(firstRow.locator('img')).toHaveAttribute('src', /headshots\/nba\/players\/full\/103\.png/)
  await expect(firstRow.getByText('PG/SG · Free agent', { exact: true })).toBeVisible()
  if (mobile) {
    await page.setViewportSize({ width: 320, height: 720 })
    const overflow = await scroller.evaluate(node => {
      node.scrollLeft = node.scrollWidth
      return node.scrollLeft
    })
    expect(overflow).toBeGreaterThan(0)
    const sticky = await firstRow.getByRole('rowheader').boundingBox()
    const bounds = await scroller.boundingBox()
    expect(Math.abs(sticky!.x - bounds!.x)).toBeLessThan(2)
    await expectNoHorizontalScroll(page)
  }
  await firstRow.getByRole('button', { name: 'Show details for Andrew Nembhard' }).click()
  const details = results.getByRole('region', { name: 'Andrew Nembhard split details' })
  await expect(details.getByRole('link', { name: 'Player profile' })).toHaveAttribute('href', '/player/103')
  await details.getByRole('button', { name: 'Game-by-game log' }).click()
  const log = details.getByRole('region', { name: 'Andrew Nembhard game log' })
  if (mobile) {
    for (const [game, kind] of [[/Oct 22 vs BOS/, 'With'], [/Oct 23 @ BOS/, 'Without']] as const) {
      const cell = log.getByRole('rowheader', { name: game })
      const [score, label] = await Promise.all([
        cell.locator('.ww-game-score').boundingBox(),
        cell.getByText(kind, { exact: true }).boundingBox(),
      ])
      expect(label!.y).toBeGreaterThanOrEqual(score!.y + score!.height)
      expect(label!.x).toBeCloseTo(score!.x)
    }
  }
  await details.getByRole('button', { name: 'Without · 4' }).click()
  await expect(log.getByRole('link', { name: 'Box score for Oct 23 @ BOS' })).toBeVisible()
  await expect(log.getByRole('link', { name: 'Box score for Oct 22 vs BOS' })).toHaveCount(0)
  await firstRow.getByRole('button', { name: 'Share', exact: true }).click()
  const share = page.getByRole('dialog', { name: 'Share as image' })
  await expect(share).toBeVisible()
  await expect(share.getByRole('button', { name: 'Download PNG' })).toBeEnabled({ timeout: 15_000 })
  const poster = page.locator('.wwsp-poster')
  await expect(poster.locator('.wwsp-roster li')).toHaveText(['Tyrese Haliburton', /Braden Smith/])
  await expect(poster.locator('.wwsp-split-numbers strong')).toHaveText(['2 games', '4 games'])
  await expect(poster.locator('tr').filter({ hasText: 'FG%' }).locator('small')).toHaveText(['5.0/10.0', '5.0/10.0'])
  await expect(poster.locator('tr').filter({ hasText: 'FT%' }).locator('small')).toHaveText(['2.0/2.0', '2.0/2.0'])
  await expect(poster.locator('tr').filter({ hasText: 'FG%' }).locator('td:last-child .wwsp-z-value')).toHaveText('0.0%')
  await expect(poster.locator('.wwsp-metric').filter({ hasText: 'Usage' }).locator('small')).toHaveText('+3.8%')
  await expect(poster.locator('tbody .wwsp-z-value[data-z]')).toHaveCount(season.categories.length * 3)
  const pointsValues = poster.locator('tr').filter({ hasText: 'PTS' }).locator('.wwsp-z-value')
  await expect(pointsValues.last()).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)') // the change is a solid chip
  const pointsHeat = await pointsValues.evaluateAll(cells =>
    cells.map(cell => Number(cell.getAttribute('data-z'))))
  expect(pointsHeat[1]).toBeGreaterThan(pointsHeat[0])
  expect(pointsHeat[2]).toBeCloseTo(pointsHeat[1] - pointsHeat[0])
  await share.getByRole('button', { name: 'View full size' }).click()
  await expect(page.getByAltText(/Andrew Nembhard.*full size/)).toBeVisible()
  await page.getByRole('button', { name: 'Close full-size image' }).click()

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    share.getByRole('button', { name: 'Download PNG' }).click(),
  ])
  const path = testInfo.outputPath('with-without.png')
  await download.saveAs(path)
  const png = await readFile(path)
  expect(png.toString('ascii', 1, 4)).toBe('PNG')
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  expect(width).toBe(1440) // 720px poster at the share pipeline's default 2× scale
  expect(height).toBeGreaterThan(width)
  await testInfo.attach('With / Without poster', { path, contentType: 'image/png' })
  const clipped = await poster.locator('h2, .wwsp-split-numbers strong, .wwsp-roster strong, td').evaluateAll(elements =>
    elements.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent))
  expect(clipped).toEqual([])
  await share.getByRole('button', { name: 'Close', exact: true }).click()
  await expectNoHorizontalScroll(page)
})

test('a saved team with no games shows the API empty state', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('fw:withWithout.team', '11')
  })
  await page.route('https://a.espncdn.com/**', route => route.abort())
  await mockApi(page, {
    '/players/': { players: [], total_count: 0, has_more: false, limit: 1200, page: 1 },
    '/nba/with-without/teams': { teams: [
      { team_id: 11, abbr: 'IND', name: season.name, has_out_today: false },
      { team_id: 2, abbr: 'BOS', name: 'Boston Celtics', has_out_today: false },
    ] },
    '/nba/with-without/11': { ...season, games: [], players: [] },
  })

  await page.goto(`/with-without${isMobile(page) ? '?ff=mobile' : ''}`)
  await expect(page.getByRole('button', { name: /NBA team Indiana Pacers/ })).toBeVisible()
  await expect(page.getByText('No game data is available for this team.')).toBeVisible()
  await expect(page.getByText('No players on this team have missed a game yet.')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Teammate impact' })).toHaveCount(0)
})

test('a period narrows the whole comparison, and the game log carries a Z-score', async ({ page }) => {
  const mobile = isMobile(page)
  await page.clock.setFixedTime(new Date('2026-10-29T12:00:00-04:00')) // the day after the last game: the picker allows no future dates
  await page.addInitScript(() => localStorage.setItem('fw:withWithout.team', '11'))
  await page.route('https://a.espncdn.com/**', route => route.abort())
  await mockApi(page, {
    '/players/': { players: [
      { player_id: 101, player_name: 'Tyrese Haliburton', positions: ['PG'], team_id: 0, stats: rankStats(250) },
      { player_id: 102, player_name: 'Braden Smith', positions: ['PG'], team_id: 0, stats: rankStats(100) },
      { player_id: 103, player_name: 'Andrew Nembhard', positions: ['PG', 'SG'], team_id: 0, stats: rankStats(150) },
    ], total_count: 3, has_more: false, limit: 1200, page: 1, actual_end: '2026-10-28' },
    '/teams/': [{ ...owner, team_name: owner.name }],
    '/nba/with-without/teams': { teams: [{ team_id: 11, abbr: 'IND', name: season.name, has_out_today: true }] },
    '/nba/with-without/11': season,
  })
  await page.goto(`/with-without${mobile ? '?ff=mobile' : ''}`)
  await page.getByRole('button', { name: /Tyrese Haliburton.*Missed 3/ }).click()

  const setup = page.getByRole('region', { name: 'Set up comparison' })
  const split = page.getByRole('region', { name: 'Game split' })
  const count = (kind: string) => split.locator(`.ww-cohort[data-tone="${kind}"] strong`)
  await expect(count('with')).toHaveText('4')
  await expect(count('without')).toHaveText('3')

  await setup.getByRole('button', { name: /Custom/ }).click()
  await setup.getByLabel('Start date').fill('2026-10-25')
  await setup.getByLabel('End date').fill('2026-10-28')
  await setup.getByRole('button', { name: 'Apply' }).click()
  await expect(setup.getByText('Oct 25 – Oct 28 · 4 team games')).toBeVisible()
  await expect(count('with')).toHaveText('2')
  await expect(count('without')).toHaveText('2')
  await expectNoHorizontalScroll(page)

  const results = page.getByRole('region', { name: 'Teammate impact' })
  await results.getByRole('button', { name: 'Table', exact: true }).click()
  await results.getByRole('button', { name: 'Show details for Andrew Nembhard' }).click()
  await results.getByRole('button', { name: 'Game-by-game log' }).click()
  const log = results.getByRole('region', { name: 'Andrew Nembhard game log' })
  await expect(log.getByRole('columnheader').nth(1)).toHaveText('Z')
  await expect(log.getByRole('rowheader', { name: /Oct 25/ })).toBeVisible()
  await expect(log.getByRole('rowheader', { name: /Oct 24/ })).toHaveCount(0)
  const scores = log.getByRole('button', { name: /z-score/i })
  await expect(scores).toHaveCount(4)
  await expect(scores.first()).toHaveText(/^[+-]?\d+\.\d{2}$/)
  await scores.first().click()
  await expect(page.getByText('This game vs the league average', { exact: false })).toBeVisible()
  await expectNoHorizontalScroll(page)

  await page.keyboard.press('Escape')
  await setup.getByRole('button', { name: /Full Season/ }).click()
  await expect(count('with')).toHaveText('4')
  await expect(count('without')).toHaveText('3')
})
