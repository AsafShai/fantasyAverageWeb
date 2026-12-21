import type { WithWithoutTeamSeason } from '../src/types/withWithout'
import { mockApi } from './support/mockApi'
import { expect, expectNoHorizontalScroll, isMobile, test } from './support/test'

const line = (pts: number) => [28, pts, 5, 3, 1, 1, 2, 5, 10, 2, 2]
const owner = { team_id: 9, name: 'My Fantasy Team', abbrev: 'MYT' }
const season: WithWithoutTeamSeason = {
  team_id: 11, abbr: 'IND', name: 'Indiana Pacers', season: '2026-27',
  categories: ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'], reverse_categories: [],
  line_fields: ['MIN', 'PTS', 'REB', 'AST', 'STL', 'BLK', '3PM', 'FGM', 'FGA', 'FTM', 'FTA'],
  games: Array.from({ length: 7 }, (_, i) => ({
    game_id: `g${i}`, date: `2026-10-${22 + i}`, opp: 'BOS', home: i % 2 === 0, result: i === 1 ? 'L 112-104' : 'W 110-100',
  })),
  players: [
    { player_id: 101, name: 'Tyrese Haliburton', pos: 'PG', two_way: false, approx: false, owner: null, out_today: { status: 'Out', note: 'Left hamstring strain' }, lines: [line(22), 0, line(22), 0, line(22), 0, line(22)] },
    { player_id: 102, name: 'Braden Smith', pos: 'G', two_way: true, approx: false, owner: null, out_today: null, lines: [line(8), line(8), line(8), 0, 0, 0, null] },
    { player_id: 103, name: 'Andrew Nembhard', pos: 'PG', two_way: false, approx: false, owner: null, out_today: null, lines: [10, 20, 10, 20, 10, 20, 10].map(line) },
    { player_id: 104, name: 'Obi Toppin', pos: 'PF', two_way: false, approx: false, owner, out_today: null, lines: [16, 12, 16, 12, 16, 12, 16].map(line) },
  ],
}

test('with/without supports a complete comparison on cards and in the scrollable table', async ({ page }) => {
  const mobile = isMobile(page)
  await page.addInitScript(dark => {
    localStorage.setItem('fw:myTeam.id', '9')
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, mobile)
  await mockApi(page, {
    '/players/': { players: [], total_count: 0, has_more: false, limit: 1200, page: 1 },
    '/teams/': [{ ...owner, team_name: owner.name }],
    '/nba/with-without/teams': { teams: [
      { team_id: 11, abbr: 'IND', name: 'Indiana Pacers', has_out_today: true },
      { team_id: 2, abbr: 'BOS', name: 'Boston Celtics', has_out_today: false },
    ] },
    '/nba/with-without/11': season,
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
  const picker = page.getByRole('searchbox', { name: 'Search players who missed games' })
  await expect(picker).toBeVisible()
  await expect(picker).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  const firstPick = page.getByRole('button', { name: /Tyrese Haliburton.*Missed 3/ })
  await expect(firstPick).toContainText('Left hamstring strain')
  await expect(firstPick.locator('img')).toHaveAttribute('src', /headshots\/nba\/players\/full\/101\.png/)
  await expect(firstPick.locator('img').locator('..')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(firstPick.locator('img').locator('..')).toHaveCSS('border-top-width', '0px')
  await expect(page.getByRole('button', { name: /Braden Smith/ }).getByText('BS', { exact: true })).toBeVisible()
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
  await expect(andrew.getByText('+10.0', { exact: true })).toBeVisible()
  await expect(andrew).toHaveCSS('background-color', mobile ? 'rgb(25, 37, 54)' : 'rgb(255, 255, 255)')
  const statRows = await andrew.locator('.ww-player-stats > div').evaluateAll(cells => {
    const rows = new Map<number, number>()
    for (const cell of cells) {
      const top = cell.getBoundingClientRect().top
      rows.set(top, (rows.get(top) ?? 0) + 1)
    }
    return [...rows.values()]
  })
  expect(statRows).toEqual(mobile ? [3, 3, 3] : [5, 4])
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
  const cards = results.getByRole('article')
  const [first, second] = await Promise.all([cards.nth(0).boundingBox(), cards.nth(1).boundingBox()])
  if (mobile) {
    expect(second!.y).toBeGreaterThanOrEqual(first!.y + first!.height)
  } else {
    expect(second!.y).toBe(first!.y)
    expect(second!.x).toBeGreaterThanOrEqual(first!.x + first!.width)
  }

  await page.getByRole('button', { name: 'Add player' }).click()
  await page.getByRole('button', { name: /Braden Smith.*Missed 3/ }).click()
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
  await share.getByRole('button', { name: 'Close', exact: true }).click()
  await expectNoHorizontalScroll(page)
})

test('old preview URLs still use the saved team and show the API empty state', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('fw:withWithout.team', '11')
    localStorage.setItem('fw:withWithout.demoTeam', '2')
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

  await page.goto(`/with-without?demo=1${isMobile(page) ? '&ff=mobile' : ''}`)
  await expect(page.getByRole('button', { name: /NBA team Indiana Pacers/ })).toBeVisible()
  await expect(page.getByText('No game data is available for this team.')).toBeVisible()
  await expect(page.getByText('No players on this team have missed a game yet.')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Teammate impact' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /try demo data|use live data/i })).toHaveCount(0)
})
