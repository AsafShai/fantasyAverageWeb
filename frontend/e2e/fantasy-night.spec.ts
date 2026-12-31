import { readFileSync } from 'node:fs'
import type { Page, Route } from '@playwright/test'
import { test, expect, expectNoHorizontalScroll, isMobile } from './support/test'
import { mockApi } from './support/mockApi'

// Fantasy Night: every fantasy team that played last night, ranked by its
// starters' mean Night Z, with a team filter, Starters only and a share poster.
// "Now" is 2026-10-19 (support/test.ts), so last night is Sunday, Oct 18.

const NIGHT = '2026-10-18'
const CATEGORIES = ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS']

const TEAMS = [
  { team_id: 1, team_name: 'Fantasy One', abbrev: 'ONE' },
  { team_id: 2, team_name: 'Second Team', abbrev: 'TWO' },
  { team_id: 3, team_name: 'Third Wheel', abbrev: 'THR' },
]

const side = (abbreviation: string, score: number, winner: boolean) => ({
  team_id: abbreviation, name: abbreviation, short_name: abbreviation, abbreviation, logo: '', color: '000000',
  record: '1-0', score, winner,
})

const GAME = {
  game_id: '401', status: 'final', status_detail: 'Final', start_time: '2026-10-18T23:30Z', broadcast: '', venue: '',
  away: side('LAL', 110, true), home: side('BOS', 100, false),
}

function line(id: string, name: string, team: (typeof TEAMS)[number], started: boolean, pts: number, reb: number, fgm: number, fga: number) {
  return {
    player_id: id, name, position: 'G', team_abbr: 'LAL', team_logo: '', opponent_abbr: 'BOS', is_home: false,
    game_id: GAME.game_id, game_status: 'final', min: '30', pts: String(pts), reb: String(reb), ast: '0', stl: '0',
    blk: '0', tov: '0', fg: `${fgm}-${fga}`, fg3: '0-0', ft: '0-0',
    stats: { MIN: 30, PTS: pts, REB: reb, 'FG%': fga ? fgm / fga : 0, FGM: fgm, FGA: fga },
    fantasy_team: team.abbrev, fantasy_team_name: team.team_name,
    lineup_slot: started ? 'PG' : 'BE', started,
  }
}

const VALUES = {
  date: NIGHT,
  complete: true,
  games_counted: 1,
  categories: CATEGORIES,
  reverse_categories: [],
  players: [
    { ...line('1', 'Ace Starter', TEAMS[0], true, 30, 8, 12, 20), usg: '31.5%' },
    { ...line('2', 'Cold Starter', TEAMS[0], true, 6, 2, 2, 10), usg: '12.0%' },
    line('3', 'Bench Spark', TEAMS[0], false, 22, 6, 9, 15),
    line('4', 'Big Night', TEAMS[1], true, 34, 12, 13, 20),
    // Unrostered: only shows in the player view.
    { ...line('5', 'Free Agent', TEAMS[0], true, 40, 10, 15, 20), fantasy_team: null, fantasy_team_name: null, lineup_slot: null, started: null },
  ],
}

// The season pool Night Z is measured against: half the league at 10 / 4 /
// 45%, half at 20 / 8 / 50%.
const seasonPlayer = (i: number) => {
  const high = i % 2 === 1
  const gp = 10
  const pts = high ? 20 : 10
  const reb = high ? 8 : 4
  const fga = 15
  const fgm = high ? 7.5 : 6.75
  return {
    player_name: `Season ${i}`, pro_team: 'LAL', positions: ['G'], team_id: 0, status: 'FREEAGENT',
    stats: {
      pts: pts * gp, reb: reb * gp, ast: 0, stl: 0, blk: 0, fgm: fgm * gp, fga: fga * gp, ftm: 0, fta: 0,
      fg_percentage: fgm / fga, ft_percentage: 0, three_pm: 0, minutes: 30 * gp, gp,
      stats: { PTS: pts * gp, REB: reb * gp, 'FG%': fgm / fga },
    },
  }
}
const PLAYERS = { players: Array.from({ length: 40 }, (_, i) => seasonPlayer(i)), total_count: 40, page: 1, limit: 1200, has_more: false }
const RANKINGS = {
  categories: CATEGORIES,
  totals_rankings: [],
  averages_rankings: [
    { team: TEAMS[0], gp: 80, stats: { PTS: 20, 'FG%': .5 } },
    { team: TEAMS[1], gp: 100, stats: { PTS: 12, 'FG%': .4 } },
    { team: TEAMS[2], gp: 0, stats: { PTS: 0, 'FG%': 0 } },
  ],
}

// A 1x1 transparent PNG.
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')

async function scoreboard(route: Route) {
  const date = new URL(route.request().url()).searchParams.get('date')
  // No date: the current night, as the backend picks it.
  if (!date) return route.fulfill({ json: { date: NIGHT, games: [GAME], next_tip: null } })
  await route.fulfill({ json: { date, games: date === NIGHT ? [GAME] : [] } })
}

async function values(route: Route) {
  const date = new URL(route.request().url()).searchParams.get('date')
  await route.fulfill({ json: date === NIGHT ? VALUES : { ...VALUES, date, players: [] } })
}

test.beforeEach(async ({ page }) => {
  // Headshots stay on this machine, so the poster exports the same everywhere.
  await page.route('https://a.espncdn.com/**', (route) => route.fulfill({ contentType: 'image/png', body: PIXEL }))
  await mockApi(page, {
    '/nba/season': { start: '2026-10-01', end: '2027-04-30' },
    '/nba/scoreboard': scoreboard,
    '/nba/scoreboard/values': values,
    '/players/': PLAYERS,
    '/teams/': TEAMS,
    '/rankings': RANKINGS,
  })
})

const url = (page: Page, path = '/fantasy-night') => (isMobile(page) ? `${path}${path.includes('?') ? '&' : '?'}ff=mobile` : path)

const teamCards = (page: Page) => page.getByTestId('night-team')

async function setStartersOnly(page: Page, on: boolean) {
  const name = on ? 'Starters only' : 'All players'
  await page.getByRole('radiogroup', { name: 'Players shown' }).getByRole('radio', { name }).click()
}

async function openAll(page: Page) {
  await page.getByRole('button', { name: 'Open all' }).click()
}

async function untickTeam(page: Page, team: string) {
  await page.getByRole('button', { name: /^Fantasy teams:/ }).click()
  await page.getByRole('group', { name: 'Fantasy teams' }).getByRole('checkbox', { name: team }).uncheck()
  if (isMobile(page)) await page.getByRole('button', { name: 'Done' }).click()
  else await page.keyboard.press('Escape')
}

test('player view shows all slate lines in a sortable table with independent roster filters', async ({ page }) => {
  await page.goto(url(page))
  const mode = page.getByRole('tablist', { name: 'Fantasy Night view' })
  const teamsTab = mode.getByRole('tab', { name: 'By fantasy team' })
  const playersTab = mode.getByRole('tab', { name: 'By players' })
  const filters = page.getByRole('radiogroup', { name: 'Players shown' })
  await expect(teamsTab).toHaveAttribute('aria-selected', 'true')
  await expect(teamCards(page)).toHaveCount(2)
  await expect(filters.getByRole('radio')).toHaveText(['All players', 'Starters only'])
  await expect(filters.getByRole('radio', { name: 'All players' })).toBeChecked()
  if (!isMobile(page)) {
    const controls = await Promise.all([
      mode.boundingBox(), filters.boundingBox(),
      page.getByRole('button', { name: 'Fantasy teams: All teams' }).boundingBox(),
      page.getByRole('button', { name: 'Share', exact: true }).boundingBox(),
    ])
    const centers = controls.map(box => box!.y + box!.height / 2)
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(2)
  }
  await untickTeam(page, 'Second Team')
  await teamsTab.press('ArrowRight')
  await expect(playersTab).toBeFocused()
  await expect(playersTab).toHaveAttribute('aria-selected', 'true')

  const table = page.getByRole('table', { name: 'Fantasy Night player stats' })
  const playersPanel = page.getByRole('tabpanel', { name: 'By players' })
  await expect(playersPanel.getByRole('table')).toBeVisible()
  await expect(page.getByRole('tabpanel', { name: 'By fantasy team' })).toHaveCount(0)
  const headers = table.getByRole('columnheader')
  const names = table.getByRole('rowheader').getByRole('link')
  const ranks = table.locator('tbody tr > :first-child')
  await expect(filters.getByRole('radio')).toHaveText(['All', 'Rostered', 'Started', 'FA'])
  await expect(filters.getByRole('radio', { name: 'All' })).toBeChecked()
  await expect(headers).toHaveText(['Rank', 'Player', 'Night Z ▼', 'Fantasy team', 'MIN', 'USG%', ...CATEGORIES])
  await expect(headers.getByRole('button')).toHaveCount(14)
  await expect(names).toHaveText(['Free Agent', 'Big Night', 'Ace Starter', 'Bench Spark', 'Cold Starter'])
  await expect(ranks).toHaveText(['1', '2', '3', '4', '5'])
  const freeAgent = table.getByRole('row', { name: /Free Agent/ }).getByRole('cell', { name: 'FA' })
  await expect(freeAgent).toBeVisible()
  await expect(freeAgent.getByRole('img')).toHaveCount(0)
  const starterTeam = table.getByRole('row', { name: /Ace Starter/ }).getByRole('cell', { name: /Fantasy One/ })
  const benchTeam = table.getByRole('row', { name: /Bench Spark/ }).getByRole('cell', { name: /Fantasy One/ })
  await expect(starterTeam).toHaveText('Fantasy One')
  await expect(starterTeam.getByRole('img', { name: 'Started' })).toBeVisible()
  await expect(table.getByRole('row', { name: /Ace Starter/ }).getByText('12-20', { exact: true })).toBeVisible()
  await expect(benchTeam).toHaveText('Fantasy One')
  await expect(benchTeam.getByRole('img', { name: 'Benched' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Fantasy teams:/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0)

  const usage = table.getByRole('columnheader', { name: 'USG%' })
  await usage.getByRole('button').click()
  await expect(usage).toHaveAttribute('aria-sort', 'descending')
  await expect(names).toHaveText(['Ace Starter', 'Cold Starter', 'Free Agent', 'Big Night', 'Bench Spark'])
  await usage.getByRole('button').click()
  await expect(usage).toHaveAttribute('aria-sort', 'ascending')
  await expect(names).toHaveText(['Cold Starter', 'Ace Starter', 'Free Agent', 'Big Night', 'Bench Spark'])
  await expect(ranks).toHaveText(['5', '3', '1', '2', '4'])
  await filters.getByRole('radio', { name: 'FA', exact: true }).click()
  await expect(names).toHaveText(['Free Agent'])
  await expect(ranks).toHaveText(['1'])
  await expect(usage).toHaveAttribute('aria-sort', 'ascending')
  await filters.getByRole('radio', { name: 'Rostered' }).click()
  await expect(names).toHaveText(['Cold Starter', 'Ace Starter', 'Big Night', 'Bench Spark'])
  await expect(ranks).toHaveText(['4', '2', '1', '3'])
  await filters.getByRole('radio', { name: 'Started' }).click()
  await expect(names).toHaveText(['Cold Starter', 'Ace Starter', 'Big Night'])
  await expect(ranks).toHaveText(['3', '2', '1'])

  if (isMobile(page)) {
    const scrollRegion = page.getByRole('region', { name: 'Fantasy Night player stats' })
    await scrollRegion.evaluate(el => { el.scrollLeft = 0 })
    await scrollRegion.evaluate(el => { el.scrollLeft = el.scrollWidth })
    const scrollEdge = (await scrollRegion.boundingBox())!.x
    await expect.poll(async () => Math.abs((await table.getByRole('rowheader').first().boundingBox())!.x - scrollEdge)).toBeLessThan(2)
    await expect.poll(() => scrollRegion.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
  }
  await expectNoHorizontalScroll(page)

  await page.getByRole('button', { name: 'Previous day' }).click()
  await expect(page.getByText('No NBA games on Saturday, Oct 17.')).toBeVisible()
  await expect(playersTab).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('button', { name: 'Last night' }).click()
  await expect(usage).toHaveAttribute('aria-sort', 'ascending')
  await expect(filters.getByRole('radio', { name: 'Started' })).toBeChecked()
  const rank = table.getByRole('columnheader', { name: 'Rank' })
  await rank.getByRole('button').click()
  await expect(rank).toHaveAttribute('aria-sort', 'ascending')
  await expect(names).toHaveText(['Big Night', 'Ace Starter', 'Cold Starter'])
  await rank.getByRole('button').click()
  await expect(rank).toHaveAttribute('aria-sort', 'descending')
  await expect(ranks).toHaveText(['3', '2', '1'])
  await filters.getByRole('radio', { name: 'All' }).click()
  await expect(ranks).toHaveText(['5', '4', '3', '2', '1'])
  await playersTab.press('Home')
  await expect(teamsTab).toBeFocused()
  await expect(page.getByRole('tabpanel', { name: 'By fantasy team' })).toBeVisible()
  await expect(teamCards(page)).toHaveCount(1)
  await expect(teamCards(page).first()).toHaveAccessibleName('Fantasy One, rank 2')
})

test('player view switches between stats and category Z-scores while keeping the heatmap and Night Z breakdown', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('fw:playerRankings.weights', JSON.stringify({ PTS: 1.5, AST: 0 }))
  })
  await page.goto(url(page))
  const mode = page.getByRole('tablist', { name: 'Fantasy Night view' })
  await mode.getByRole('tab', { name: 'By players' }).click()
  const values = page.getByRole('radiogroup', { name: 'Category values' })
  const statsView = values.getByRole('radio', { name: 'Stats', exact: true })
  const zView = values.getByRole('radio', { name: 'Z-scores' })
  await expect(statsView).toBeChecked()
  const table = page.getByRole('table', { name: 'Fantasy Night player stats' })
  const row = (name: string) => table.getByRole('row', { name: new RegExp(name) })
  const ace = row('Ace Starter')
  const points = ace.getByRole('cell', { name: '30', exact: true }).last()
  const benchPoints = row('Bench Spark').getByRole('cell', { name: '22', exact: true })
  const coldPoints = row('Cold Starter').getByRole('cell', { name: '6', exact: true })
  const fg = ace.getByRole('cell', { name: /60%.*12-20/ })
  const ft = ace.getByRole('cell', { name: /0-0/ }).first()
  await expect(points).toHaveAttribute('style', /var\(--mr-up\) 28%/)
  await expect(benchPoints).toHaveAttribute('style', /var\(--mr-up\)/)
  await expect(benchPoints).not.toHaveAttribute('style', /var\(--mr-up\) 28%/)
  await expect(coldPoints).toHaveAttribute('style', /var\(--mr-down\)/)
  await expect(ft).not.toHaveAttribute('style')
  await expect(fg).toHaveAccessibleName('60% 12-20')
  await expectNoHorizontalScroll(page)

  await zView.click()
  await expect(zView).toBeChecked()
  await expect(table.getByRole('columnheader')).toHaveText([
    'Rank', 'Player', 'Night Z ▼', 'Fantasy team', 'MIN', 'USG%', ...CATEGORIES.map(category => `${category}_z`),
  ])
  const aceZPoints = ace.getByRole('cell', { name: '+3.00', exact: true })
  await expect(aceZPoints).toHaveAttribute('style', /var\(--mr-up\) 28%/)
  await expect(ace.getByRole('cell', { name: /12-20|60%/ })).toHaveCount(0)
  const ftCol = await table.getByRole('columnheader', { name: 'FT%_z', exact: true }).evaluate(el => (el as HTMLTableCellElement).cellIndex)
  await expect(ace.locator(':scope > *').nth(ftCol)).toHaveText('—')
  await expect(ace.getByRole('cell', { name: '31.5%', exact: true })).toBeVisible()
  await expect(table.getByRole('columnheader', { name: 'Night Z' })).toHaveAttribute('aria-sort', 'descending')
  await expectNoHorizontalScroll(page)

  const score = ace.getByRole('button', { name: /Ace Starter z-score .*show breakdown/ })
  await score.click()
  const breakdown = page.getByRole('dialog', { name: 'Ace Starter' })
  await expect(breakdown.getByText(await score.innerText(), { exact: true })).toBeVisible()
  await expect(breakdown).toContainText('your category weights')
  await expect(breakdown.getByRole('listitem')).toHaveCount(CATEGORIES.length)
  const ptsBreakdown = breakdown.getByRole('listitem').filter({ hasText: /^PTS/ })
  await expect(ptsBreakdown.getByText('+3.00', { exact: true })).toBeVisible()
  await expect(ptsBreakdown).toContainText('×1.5 → +4.50 weighted Z')
  await expect(breakdown.getByRole('listitem').filter({ hasText: /^AST/ })).toContainText('Punted · counts as 0')
  await expect(breakdown.getByRole('listitem').filter({ hasText: /^FG%/ })).toContainText('60.0% · 12-20')
  await page.keyboard.press('Escape')
  await expect(breakdown).not.toBeVisible()
  await statsView.click()
  await expect(table.getByRole('columnheader', { name: 'FT%', exact: true })).toBeVisible()
  await expect(points).toHaveAttribute('style', /var\(--mr-up\) 28%/)
  await expect(fg).toHaveAccessibleName('60% 12-20')
  await mode.getByRole('tab', { name: 'By fantasy team' }).click()
  await expect(values).toHaveCount(0)
})

test('the player map has its own filters, zooms to a player and fits the screen', async ({ page }) => {
  await page.goto(url(page))
  await page.getByRole('tab', { name: 'By players' }).click()
  const mode = page.getByRole('radiogroup', { name: 'Show players as' })
  const map = page.getByTestId('night-scatter')
  const count = map.getByTestId('night-scatter-count')
  const table = page.getByRole('table', { name: 'Fantasy Night player stats' })
  const tableRows = table.locator('tbody tr')
  // Where each player is drawn, as a photo or a dot.
  const spots = async () => new Map(await map.locator('.sm-chart [data-key]').evaluateAll(marks => marks.map((mark): [string, string] => {
    const { x, y, width, height } = mark.getBoundingClientRect()
    return [mark.getAttribute('data-key')!, `${Math.round(x + width / 2)},${Math.round(y + height / 2)}`]
  })))
  // The table comes first; the graph takes its place, and its filters with it.
  await expect(table).toBeVisible()
  await expect(map).toHaveCount(0)
  await mode.getByRole('radio', { name: 'Graph' }).click()
  await expect(table).toHaveCount(0)
  await expect(page.getByRole('radiogroup', { name: 'Players shown' })).toHaveCount(0)
  await expect(map.getByRole('heading', { name: 'Player map' })).toBeVisible()
  await expect(count).toHaveText('5 of 5 players')
  await expect.poll(async () => (await spots()).size).toBe(5)
  await expect(map.locator('.sm-chart image').first()).toBeAttached()

  const group = map.getByRole('radiogroup', { name: 'Players on the map' })
  const team = map.getByLabel('Map fantasy team')
  await group.getByRole('radio', { name: 'FA' }).click()
  await expect(count).toHaveText('1 of 5 players')
  // Free agents have no fantasy team, so that level is off.
  await expect(team).toBeDisabled()
  await group.getByRole('radio', { name: 'All' }).click()
  await team.selectOption({ label: 'Fantasy One' })
  await expect(count).toHaveText('3 of 5 players')
  await group.getByRole('radio', { name: 'Started' }).click()
  await expect(count).toHaveText('2 of 5 players')
  await map.getByRole('button', { name: 'Reset filters' }).click()
  await expect(count).toHaveText('5 of 5 players')

  // Any fantasy team can be highlighted; that hides nobody.
  const highlight = map.getByLabel('Fantasy team to highlight')
  await highlight.selectOption({ label: 'Fantasy One' })
  await expect(map.locator('.sm-chart [data-marked]').first()).toBeAttached()
  await expect(map.getByRole('list', { name: 'Legend' })).toContainText('Fantasy One')
  await expect(count).toHaveText('5 of 5 players')

  // The table's filter leaves the graph alone, and the graph's left the table alone.
  await mode.getByRole('radio', { name: 'Table' }).click()
  await expect(tableRows).toHaveCount(5)
  await page.getByRole('radiogroup', { name: 'Players shown' }).getByRole('radio', { name: 'FA' }).click()
  await expect(tableRows).toHaveCount(1)
  await mode.getByRole('radio', { name: 'Graph' }).click()
  await expect(count).toHaveText('5 of 5 players')

  await expect(map.getByLabel('Map min minutes', { exact: true })).toHaveValue('10')
  await expect(map.getByRole('button', { name: 'Reset filters' })).toHaveCount(0)
  await map.getByLabel('Map min minutes', { exact: true }).fill('31')
  await expect(count).toHaveText('0 of 5 players')
  await expect(map.locator('.sm-chart')).toHaveCount(0)
  await map.getByRole('button', { name: 'Show all players' }).click()
  await expect(map.getByLabel('Map min minutes', { exact: true })).toHaveValue('0')
  await expect.poll(async () => (await spots()).size).toBe(5)

  const stat = map.getByRole('group', { name: 'Stat' })
  await stat.getByRole('button', { name: 'zPTS', exact: true }).click()
  await map.getByRole('radiogroup', { name: 'Map values' }).getByRole('radio', { name: 'Stats' }).click()
  await expect(map.getByRole('button', { name: /^Free Agent, 40,/ })).toBeVisible()
  await expect(stat.getByRole('button', { name: 'PTS', exact: true })).toBeVisible()
  // Equal values (everyone played 30 minutes) stand side by side instead of hiding each other.
  await stat.getByRole('button', { name: 'MIN' }).click()
  await expect.poll(async () => new Set((await spots()).values()).size).toBe(5)

  await map.getByRole('group', { name: 'Stat' }).getByRole('button', { name: 'Night Z' }).click()
  // A tile's Night Z opens its breakdown, as in the table, and does not move the map.
  await map.locator('.nm-ends').getByRole('button', { name: /show breakdown$/ }).first().click()
  await expect(page.getByRole('dialog')).toContainText('league avg')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(map.getByRole('button', { name: /^Clear pins/ })).toHaveCount(0)
  await map.getByLabel('Find a player on the map').fill('Cold Starter')
  await expect(map.getByRole('button', { name: /^Clear pins/ })).toBeVisible()
  await expect(map.locator('.sm-chart text', { hasText: 'Cold Starter' })).toBeVisible()
  // A pinned player's whole line is under the map, to compare.
  const compared = map.getByRole('table', { name: 'Pinned players compared' })
  await expect(compared.locator('tbody tr')).toHaveCount(1)
  await expect(compared.getByRole('link', { name: 'Cold Starter' })).toBeVisible()
  await map.getByRole('button', { name: 'Reset view' }).click()
  await expect(map.getByText('1.0×')).toBeVisible()
  await expect.poll(async () => (await spots()).size).toBe(5)
  await expectNoHorizontalScroll(page)

  if (!isMobile(page)) {
    // The wheel scrolls the page past the map, in both directions, and never zooms it.
    await map.locator('.sm-chart').hover()
    for (const by of [-120, 120]) {
      const from = await page.evaluate(() => window.scrollY)
      await page.mouse.wheel(0, by)
      await expect.poll(() => page.evaluate(() => window.scrollY)).not.toBe(from)
    }
    await expect(map.getByText('1.0×')).toBeVisible()
  }

  // Another night, or the other view, does not start the map over.
  await stat.getByRole('button', { name: 'PTS' }).click()
  await team.selectOption({ label: 'Fantasy One' })
  await expect(count).toHaveText('3 of 5 players')
  await page.getByRole('button', { name: 'Previous day' }).click()
  await expect(map).toHaveCount(0)
  await page.getByRole('button', { name: 'Last night' }).click()
  await expect(count).toHaveText('3 of 5 players')
  await expect(stat.getByRole('button', { name: 'PTS' })).toHaveAttribute('aria-pressed', 'true')
  await expect(compared.locator('tbody tr')).toHaveCount(1)

  // The map goes out as one image, the same from a phone or a computer, with a message that says what it is.
  await map.getByRole('button', { name: 'Share', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Share as image' })
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({ timeout: 15_000 })
  const poster = page.locator('.share-card--nightmap')
  await expect(poster).toContainText('Points')
  // It opens on the whole league, whatever is marked on the page.
  await expect(dialog.getByRole('radio', { name: 'Whole league' })).toBeChecked()
  await expect(poster.locator('.nmp-chart image').first()).toBeAttached()
  await expect(poster.locator('.nmp-chart [data-marked]')).toHaveCount(0)
  await expect(poster).toContainText('Night’s average')
  // One click puts the marked team on it, without touching the page.
  await dialog.getByRole('radio', { name: 'Fantasy One' }).click()
  await expect(poster.locator('.nmp-chart [data-marked]').first()).toBeAttached()
  await expect(poster).toContainText('Starters’ average')
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({ timeout: 15_000 })
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download PNG' }).click()])
  expect(download.suggestedFilename()).toMatch(/^player-map-pts-\d{4}-\d\d-\d\d\.png$/)
  const png = readFileSync((await download.path())!)
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  // 1080px with its 12px margin, at 2x.
  expect(png.readUInt32BE(16)).toBe((1080 + 24) * 2)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(map.locator('.sm-chart [data-marked]').first()).toBeAttached()

  // The graph stays picked after a reload.
  await page.reload()
  await page.getByRole('tab', { name: 'By players' }).click()
  await expect(map).toBeVisible()
})

test('ranks last night by starters, keeps the bench apart, lists the teams that sat out', async ({ page }) => {
  await page.goto(url(page))
  if (isMobile(page)) await expect(page.getByTestId('mobile-fantasy-night')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Fantasy Night' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Choose a date' })).toHaveText('Sunday, Oct 18')

  await expect(teamCards(page)).toHaveCount(2)
  await expect(teamCards(page).nth(0)).toHaveAccessibleName('Second Team, rank 1')
  await expect(teamCards(page).nth(1)).toHaveAccessibleName('Fantasy One, rank 2')
  await expect(page.getByTestId('night-summary')).toHaveText(
    '1 game · 2 of 3 teams had a starter play · 4 rostered players on the floor',
  )
  await expect(page.getByText('No player on the floor: Third Wheel')).toBeVisible()
  // No game is live, so there is nothing to switch.
  await expect(page.getByTestId('night-live-bar')).toHaveCount(0)

  // Every team starts closed: one row each, the players a click away.
  await expect(page.getByTestId('night-player')).toHaveCount(0)
  // Nothing open, so nothing to close.
  await expect(page.getByRole('button', { name: 'Open all' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Close all' })).toHaveCount(0)
  await teamCards(page).nth(1).getByRole('button', { name: 'Fantasy One', exact: true }).click()
  await expect(teamCards(page).nth(1)).toHaveAttribute('data-open', 'true')
  await expect(teamCards(page).nth(0)).toHaveAttribute('data-open', 'false')
  // Some open, some closed: both ways out.
  await expect(page.getByRole('button', { name: 'Open all' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Close all' })).toBeVisible()

  const one = teamCards(page).nth(1)
  await expect(one.getByText('2 started · 1 bench')).toBeVisible()
  await expect(one.getByRole('list', { name: 'Fantasy One starters' }).getByTestId('night-player')).toHaveCount(2)
  await expect(one.getByText('Bench, not in the average')).toBeVisible()
  await expect(one.getByRole('list', { name: 'Fantasy One bench' }).getByText('Bench Spark')).toBeVisible()

  // Every category under each player, with makes-attempts for shooting.
  const ace = one.getByTestId('night-player').filter({ hasText: 'Ace Starter' })
  await expect(ace.getByTestId('night-stat')).toHaveCount(8)
  await expect(ace.getByTestId('night-stat').first()).toContainText('FG%60%12-20')
  await expect(page.getByText('Free Agent')).toHaveCount(0)
  await expectNoHorizontalScroll(page)
})

test('starter totals and per-player averages only appear in the Avg Z breakdown', async ({ page }) => {
  await page.goto(url(page))
  const team = teamCards(page).filter({ has: page.getByRole('heading', { name: 'Fantasy One' }) })
  const trigger = team.getByTestId('night-team-avg')
  const dialog = page.getByRole('dialog', { name: 'Fantasy One' })
  const summary = dialog.getByRole('region', { name: 'Fantasy One starter stats' })
  await expect(page.getByTestId('night-starter-stat')).toHaveCount(0)
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  if (isMobile(page)) await trigger.tap()
  else {
    await trigger.press('Enter')
    await expect(dialog).toBeFocused()
  }
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')

  const cells = summary.getByTestId('night-starter-stat')
  const points = cells.filter({ has: page.getByText('PTS', { exact: true }) })
  const rebounds = cells.filter({ has: page.getByText('REB', { exact: true }) })
  const fieldGoals = cells.filter({ has: page.getByText('FG%', { exact: true }) })
  const freeThrows = cells.filter({ has: page.getByText('FT%', { exact: true }) })
  await expect(summary.getByRole('heading', { name: 'Starter total' })).toBeVisible()
  await expect(points.locator('dd').first()).toHaveText('36')
  await expect(fieldGoals.locator('dd').first()).toHaveText('46.7%')
  await expect(fieldGoals.getByText('14-30')).toBeVisible()
  await expect(freeThrows.locator('dd').first()).toHaveText('—')
  const avgZ = await points.locator('dd').last().textContent()
  expect(avgZ).toMatch(/Avg Z [+\-−\d]/)
  const pointsFill = points.getByTestId('z-bar-fill')
  const reboundsFill = rebounds.getByTestId('z-bar-fill')
  await expect(pointsFill).toHaveClass(/bg-good-solid/)
  await expect(reboundsFill).toHaveClass(/bg-bad-solid/)
  await expect(pointsFill).toHaveAttribute('style', /left: 50%/)
  await expect(reboundsFill).toHaveAttribute('style', /right: 50%/)
  const pointsWidth = await pointsFill.evaluate(bar => Number.parseFloat(bar.style.width))
  const reboundsWidth = await reboundsFill.evaluate(bar => Number.parseFloat(bar.style.width))
  expect(pointsWidth).toBeGreaterThan(reboundsWidth)
  expect(reboundsWidth).toBeGreaterThan(0)
  await expect(freeThrows.getByTestId('z-bar-fill')).toHaveCount(0)

  await expect(cells).toHaveCount(8)
  const rows = await cells.evaluateAll(items => new Set(items.map(item => item.getBoundingClientRect().top)).size)
  expect(rows).toBe(2)

  await summary.getByRole('button', { name: 'Average' }).click()
  await expect(summary.getByRole('heading', { name: 'Starter average' })).toBeVisible()
  await expect(points.getByText('18', { exact: true })).toBeVisible()
  await expect(points.locator('dd').last()).toHaveText(avgZ!)
  expect(await pointsFill.evaluate(bar => Number.parseFloat(bar.style.width))).toBe(pointsWidth)
  await expect(fieldGoals.getByText('46.7%', { exact: true })).toBeVisible()
  await expect(fieldGoals.getByText('14-30')).toHaveCount(0)

  await page.keyboard.press('Escape')
  await expect(page.getByTestId('night-starter-stat')).toHaveCount(0)
  if (!isMobile(page)) await expect(trigger).toBeFocused()
  await teamCards(page).filter({ has: page.getByRole('heading', { name: 'Second Team' }) }).getByTestId('night-team-avg').click()
  const second = page.getByRole('dialog', { name: 'Second Team' })
  await expect(second.getByRole('button', { name: 'Total' }))
    .toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')

  await setStartersOnly(page, true)
  await trigger.click()
  await expect(points.getByText('18', { exact: true })).toBeVisible()
  await expectNoHorizontalScroll(page)
})

test('starter averages compare against the league or the card’s own season averages', async ({ page }) => {
  await page.goto(url(page))
  const team = teamCards(page).filter({ has: page.getByRole('heading', { name: 'Fantasy One' }) })
  const dialog = page.getByRole('dialog', { name: 'Fantasy One' })
  const comparison = dialog.getByRole('region', { name: 'Fantasy One starter stats' })
  const toggle = comparison.getByRole('group', { name: 'Color VS' })
  await team.getByTestId('night-team-avg').click()
  await expect(toggle).toHaveCount(0)
  await comparison.getByRole('button', { name: 'Average' }).click()

  const points = comparison.getByTestId('night-starter-stat').filter({ has: page.getByText('PTS', { exact: true }) })
  const fieldGoals = comparison.getByTestId('night-starter-stat').filter({ has: page.getByText('FG%', { exact: true }) })
  const leagueBenchmark = points.locator('dd').filter({ hasText: 'League avg' })
  const teamBenchmark = points.locator('dd').filter({ hasText: 'Team avg' })
  await expect(toggle.getByRole('button', { name: 'League avg' })).toHaveAttribute('aria-pressed', 'true')
  await expect(points.getByText('18', { exact: true })).toBeVisible()
  await expect(leagueBenchmark).toHaveText(/League avg\s*16/)
  await expect(teamBenchmark).toHaveText(/Team avg\s*20/)
  await expect(leagueBenchmark).toHaveCSS('font-size', '10px')
  await expect(teamBenchmark).toHaveCSS('font-size', '9px')
  await expect(points).toHaveAttribute('data-comparison', 'above')
  await expect(fieldGoals.getByText('46.7%', { exact: true })).toBeVisible()
  await expect(fieldGoals.locator('dd').filter({ hasText: 'League avg' })).toHaveText(/League avg\s*45\.0%/)
  await expect(fieldGoals.locator('dd').filter({ hasText: 'Team avg' })).toHaveText(/Team avg\s*50\.0%/)
  const leagueColor = await points.evaluate(cell => getComputedStyle(cell).backgroundColor)

  await toggle.getByRole('button', { name: 'Team avg' }).click()
  await expect(leagueBenchmark).toHaveCSS('font-size', '9px')
  await expect(teamBenchmark).toHaveCSS('font-size', '10px')
  await expect(points).toHaveAttribute('data-comparison', 'below')
  await expect(points).not.toHaveCSS('background-color', leagueColor)
  await expect(points.getByTestId('z-bar-fill')).toHaveClass(/bg-good-solid/)
  await expectNoHorizontalScroll(page)
  await expect.poll(() => dialog.evaluate(panel => panel.scrollWidth <= panel.clientWidth)).toBe(true)

  await comparison.getByRole('button', { name: 'Total' }).click()
  await expect(toggle).toHaveCount(0)
  await expect(comparison.getByText('League avg')).toHaveCount(0)
  await expect(team.getByTestId('night-starter-stat')).toHaveCount(0)
})

test('Starters only and the team filter hide what they say, and stay after a reload', async ({ page }) => {
  await page.goto(url(page))
  await expect(teamCards(page)).toHaveCount(2)
  await openAll(page)
  await expect(page.getByTestId('night-player')).toHaveCount(4)

  await setStartersOnly(page, true)
  await expect(page.getByTestId('night-player')).toHaveCount(3)
  await expect(page.getByText('Bench, not in the average')).toHaveCount(0)

  await untickTeam(page, 'Second Team')
  await expect(teamCards(page)).toHaveCount(1)
  await expect(teamCards(page).first()).toHaveAccessibleName('Fantasy One, rank 2')
  await expect(page.getByRole('button', { name: 'Fantasy teams: 2 of 3 teams' })).toBeVisible()
  await expect(page.getByText('1 team hidden by the team filter')).toBeVisible()

  await page.reload()
  await expect(teamCards(page)).toHaveCount(1)
  // The only team left opens itself.
  await expect(page.getByTestId('night-player')).toHaveCount(2)

  await page.getByRole('button', { name: 'Show all' }).click()
  await setStartersOnly(page, false)
  await expect(teamCards(page)).toHaveCount(2)
  await openAll(page)
  await expect(page.getByTestId('night-player')).toHaveCount(4)
  // Everything open, so nothing left to open.
  await expect(page.getByRole('button', { name: 'Open all' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Close all' }).click()
  await expect(page.getByTestId('night-player')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Close all' })).toHaveCount(0)
  await openAll(page)
  await expect(page.getByTestId('night-player')).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Fantasy teams: All teams' })).toBeVisible()
  await expectNoHorizontalScroll(page)
})

test('steps back a night and returns with Last night', async ({ page }) => {
  await page.goto(url(page))
  await expect(teamCards(page)).toHaveCount(2)
  await page.getByRole('button', { name: 'Previous day' }).click()
  await expect(page).toHaveURL(/date=2026-10-17/)
  await expect(page.getByText('No NBA games on Saturday, Oct 17.')).toBeVisible()
  await page.getByRole('button', { name: 'Last night' }).click()
  await expect(teamCards(page)).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Last night' })).toHaveCount(0)
})

test('opens on the night the backend calls current: last night until tonight tips off, then tonight', async ({ page }) => {
  const TONIGHT = '2026-10-19'
  let tipped = false
  const tonightGame = () => ({ ...GAME, game_id: '501', status: tipped ? 'live' : 'scheduled', status_detail: tipped ? 'Q1 9:40' : '7:30 PM' })
  await mockApi(page, {
    '/nba/scoreboard': (route: Route) => {
      const date = new URL(route.request().url()).searchParams.get('date')
      // No date: the backend's current night, tonight once its first game is on.
      if (!date) {
        return route.fulfill({ json: tipped
          ? { date: TONIGHT, games: [tonightGame()], next_tip: null }
          : { date: NIGHT, games: [GAME], next_tip: '2026-10-19T23:30Z' } })
      }
      return route.fulfill({ json: { date, games: date === NIGHT ? [GAME] : date === TONIGHT ? [tonightGame()] : [] } })
    },
    '/nba/scoreboard/values': values,
  })

  // Nothing has tipped off tonight: last night, as before.
  await page.goto(url(page))
  await expect(page.getByRole('button', { name: 'Choose a date' })).toHaveText('Sunday, Oct 18')
  await expect(teamCards(page)).toHaveCount(2)

  // The first game is on: the page opens on tonight.
  tipped = true
  await page.goto(url(page))
  await expect(page.getByRole('button', { name: 'Choose a date' })).toHaveText('Monday, Oct 19')
  await expect(page).not.toHaveURL(/date=/)
  await expect(page.getByRole('button', { name: 'Tonight' })).toHaveCount(0)

  // Last night is a step back, and Tonight brings the page home.
  await page.getByRole('button', { name: 'Previous day' }).click()
  await expect(page).toHaveURL(/date=2026-10-18/)
  await expect(teamCards(page)).toHaveCount(2)
  await page.getByRole('button', { name: 'Tonight' }).click()
  await expect(page).not.toHaveURL(/date=/)
  await expect(page.getByRole('button', { name: 'Choose a date' })).toHaveText('Monday, Oct 19')
})

test('shares the night as a poster', async ({ page }) => {
  await page.goto(url(page))
  await expect(teamCards(page)).toHaveCount(2)
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Share as image' })
  await expect(dialog.getByRole('button', { name: 'Download PNG' })).toBeEnabled({ timeout: 15_000 })
  await expect(dialog.getByRole('checkbox', { name: 'Highlight my team' })).toBeVisible()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download PNG' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('fantasy-night-2026-10-19.png')
  const bytes = readFileSync((await download.path())!)
  expect(bytes.subarray(1, 4).toString()).toBe('PNG')
  // The poster (1400px, the Daily Recap's width) with its 12px margin, at 3x.
  expect(bytes.readUInt32BE(16)).toBe((1400 + 24) * 3)
})

test('the page follows the weights from Settings, and the poster stays even until asked', async ({ page }) => {
  await page.goto(url(page))
  await expect(teamCards(page)).toHaveCount(2)
  const topAvg = page.getByTestId('night-team-avg').first()
  const evenAvg = (await topAvg.textContent())!
  // The sliders are on Settings; with every category at 1 there is nothing to say here.
  const stripe = page.getByTestId('weights-stripe')
  await expect(stripe).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Category weights/ })).toHaveCount(0)

  await page.evaluate(() => localStorage.setItem('fw:playerRankings.weights', JSON.stringify({ PTS: 0 })))
  await page.reload()
  await expect(topAvg).not.toHaveText(evenAvg)
  await expect(stripe).toHaveText(/Your weights: PTS punt/)
  const myAvg = (await topAvg.textContent())!
  // Each player's PTS cell keeps its Z, greyed out.
  await openAll(page)
  await expect(page.locator('[data-testid="night-stat"][data-punted]')).toHaveCount(4)
  await expect(page.getByText(/each times your category weight/)).toBeVisible()
  await expectNoHorizontalScroll(page)

  // The poster starts with equal weights every time; my weights are a tick away.
  const share = page.getByRole('button', { name: 'Share', exact: true })
  await share.click()
  const dialog = page.getByRole('dialog', { name: 'Share as image' })
  const mine = dialog.getByRole('checkbox', { name: /Use my weights/ })
  const posterAvg = page.locator('.fnp-avg').first()
  await expect(mine).not.toBeChecked()
  await expect(posterAvg).toHaveText(evenAvg)
  await mine.check()
  await expect(posterAvg).toHaveText(myAvg)
  // White on blue: the phone shell gives plain buttons the page's text colour.
  await expect(dialog.getByRole('button', { name: 'Copy image' })).toHaveCSS('color', 'rgb(255, 255, 255)')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await share.click()
  await expect(mine).not.toBeChecked()
  await expect(posterAvg).toHaveText(evenAvg)
  await dialog.getByRole('button', { name: 'Close' }).click()

  // The stripe is the way to change them, and the gear the way back.
  await stripe.click()
  if (isMobile(page)) await expect(page).toHaveURL(/\/settings$/)
  else {
    await expect(page).toHaveURL(/\/fantasy-night/)
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  }
  await expect(page.getByRole('button', { name: /^Category weights/ })).toContainText('PTS punt')
  if (isMobile(page)) await expect(stripe).toHaveCount(0)
  await page.getByRole('link', { name: 'Close Settings' }).click()
  await expect(page).toHaveURL(/\/fantasy-night/)
  await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0)
  await expect(stripe).toBeVisible()
})

test('while a game is live, only finished games count until the switch says otherwise', async ({ page }) => {
  const LIVE_GAME = { ...GAME, game_id: '402', status: 'live', status_detail: 'Q3 5:12', away: side('NYK', 70, false), home: side('MIA', 66, false) }
  const liveLine = { ...line('6', 'Live Wire', TEAMS[0], true, 40, 14, 15, 20), game_id: '402', game_status: 'live', team_abbr: 'NYK', opponent_abbr: 'MIA' }
  const brief = { ...line('7', 'Brief Appearance', TEAMS[0], false, 0, 0, 0, 0), min: '0', stats: { MIN: 0 }, played_seconds: 1 }
  const dnp = { ...brief, player_id: '8', name: 'Did Not Play', played_seconds: 0 }
  await mockApi(page, {
    '/nba/scoreboard': (route: Route) => route.fulfill({ json: { date: NIGHT, games: [GAME, LIVE_GAME] } }),
    '/nba/scoreboard/values': (route: Route) => route.fulfill({ json: { ...VALUES, complete: false, players: [...VALUES.players, liveLine, brief, dnp] } }),
  })
  await page.goto(url(page))
  const bar = page.getByTestId('night-live-bar')
  const toggle = page.getByRole('switch', { name: 'Count live games' })
  await expect(bar).toContainText('1 game live')
  await expect(bar).toContainText('Only finished games count · 1 rostered player still playing')
  await expect(toggle).toHaveAttribute('aria-checked', 'false')

  // Off: the night is the finished game only. Live Wire is on show, under his
  // own rule like the bench, but in no average and not among the faces.
  const one = teamCards(page).filter({ has: page.getByRole('heading', { name: 'Fantasy One' }) })
  await expect(one.getByText('2 started · 1 bench · 1 still playing')).toBeVisible()
  await expect(page.getByTestId('night-summary')).toContainText('4 rostered players on the floor · finished games')
  await openAll(page)
  await expect(one.getByText('Starters still playing, not in the average yet')).toBeVisible()
  const waiting = one.getByRole('list', { name: 'Fantasy One still playing' }).getByTestId('night-player')
  await expect(waiting).toHaveCount(1)
  await expect(waiting).toContainText('Live Wire')
  await expect(waiting).toHaveAttribute('data-counted', 'false')
  await expect(one.getByRole('list', { name: 'Fantasy One starters' }).getByText('Live Wire')).toHaveCount(0)

  const mode = page.getByRole('tablist', { name: 'Fantasy Night view' })
  await mode.getByRole('tab', { name: 'By players' }).click()
  const players = page.getByRole('table', { name: 'Fantasy Night player stats' })
  await expect(players.getByRole('row', { name: /Live Wire/ }).getByText('Live', { exact: true })).toBeVisible()
  const minimum = page.getByRole('spinbutton', { name: 'Minimum minutes' })
  const increase = page.getByRole('button', { name: 'Increase minimum minutes' })
  const decrease = page.getByRole('button', { name: 'Decrease minimum minutes' })
  // Players under 10 minutes start out hidden.
  await expect(minimum).toHaveValue('10')
  await expect(players.getByRole('row', { name: /Brief Appearance/ })).toHaveCount(0)
  await minimum.fill('0')
  await expect(decrease).toBeDisabled()
  await expect(players.getByRole('row', { name: /Brief Appearance/ }).getByText('0:01', { exact: true })).toBeVisible()
  await expect(players.getByRole('row', { name: /Did Not Play/ })).toHaveCount(0)
  await minimum.fill('29')
  await increase.click()
  await expect(minimum).toHaveValue('30')
  await expect(players.getByRole('rowheader')).toHaveCount(6)
  await expect(players.getByRole('row', { name: /Brief Appearance/ })).toHaveCount(0)
  await expect(page.getByTestId('night-player-summary')).toContainText('6 of 7 players')
  const filters = page.getByRole('radiogroup', { name: 'Players shown' })
  await filters.getByRole('radio', { name: 'FA', exact: true }).click()
  await expect(players.getByRole('rowheader').getByRole('link')).toHaveText(['Free Agent'])
  await increase.click()
  await expect(minimum).toHaveValue('31')
  await expect(players).toContainText('No players match the selected filters.')
  await decrease.click()
  await expect(minimum).toHaveValue('30')
  await expect(players.getByRole('rowheader').getByRole('link')).toHaveText(['Free Agent'])
  await filters.getByRole('radio', { name: 'All', exact: true }).click()
  await minimum.fill('')
  await expect(players.getByRole('rowheader')).toHaveCount(7)
  await minimum.press('Enter')
  await expect(minimum).toHaveValue('0')
  await expect(decrease).toBeDisabled()
  await expectNoHorizontalScroll(page)
  await expect(toggle).toHaveCount(0)
  await mode.getByRole('tab', { name: 'By fantasy team' }).click()
  await expect(minimum).toHaveCount(0)
  await expect(toggle).toHaveAttribute('aria-checked', 'false')

  // On: Live Wire counts in his team's starters, marked live.
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('night-summary')).toContainText('5 rostered players on the floor · so far')
  await expect(one.getByText('3 started · 1 bench')).toBeVisible()
  // The teams opened above stay open.
  const wire = page.getByTestId('night-player').filter({ hasText: 'Live Wire' })
  await expect(wire.getByTestId('night-player-live')).toHaveText('LIVE')
  await expect(wire).toHaveAttribute('data-counted', 'true')
  await expect(one.getByText('Starters still playing, not in the average yet')).toHaveCount(0)

  // The choice is remembered.
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expectNoHorizontalScroll(page)
})
