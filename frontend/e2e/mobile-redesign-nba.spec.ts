import type { Route } from '@playwright/test'
import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { mockApi } from './support/mockApi'

// Step 5 of the mobile redesign: NBA Teams, Box Scores, Season Schedule, Injuries on a phone.

const NBA_TEAMS = [
  { team_id: '1', abbreviation: 'LAL', team_name: 'Los Angeles Lakers' },
  { team_id: '2', abbreviation: 'BOS', team_name: 'Boston Celtics' },
]

const DEPTH = {
  team_id: '1',
  team_name: 'Los Angeles Lakers',
  team_abbreviation: 'LAL',
  team_logo: '',
  record: '4-4',
  positions: [
    { abbreviation: 'PG', display_name: 'Point Guard', players: [{ id: '3992', display_name: 'James Harden', short_name: 'J. Harden' }, { id: '1', display_name: 'Bench Guard', short_name: 'B. Guard' }] },
    { abbreviation: 'C', display_name: 'Center', players: [{ id: '4066648', display_name: 'Jarrett Allen', short_name: 'J. Allen', injury: { status: 'Questionable' } }] },
  ],
}

const team = (abbreviation: string, score: number | null, winner = false) => ({
  team_id: abbreviation, name: abbreviation, short_name: abbreviation, abbreviation, logo: '', color: '1D4ED8', record: '1-0', score, winner,
})
const SCOREBOARD = {
  date: '2026-10-19',
  games: [
    { game_id: 'g1', status: 'final', status_detail: 'Final', start_time: '2026-10-19T23:00:00Z', broadcast: '', venue: '', away: team('BOS', 101), home: team('CLE', 110, true) },
    { game_id: 'g2', status: 'scheduled', status_detail: '', start_time: '2026-10-20T00:00:00Z', broadcast: '', venue: '', away: team('LAL', null), home: team('DEN', null) },
  ],
}

const line = (id: string, name: string, pts: string) => ({
  player_id: id, name, jersey: '1', position: 'G', ejected: false, on_court: false, min: '30', pts, fg: '5-10', fg3: '1-3', ft: '2-2',
  reb: '4', ast: '3', tov: '1', stl: '1', blk: '0', oreb: '1', dreb: '3', pf: '2', plus_minus: '+4',
})
const side = (abbreviation: string, score: number, winner: boolean) => ({
  ...team(abbreviation, score, winner), linescores: ['25', '25', '25', '25'],
  starters: [line(`${abbreviation}1`, `${abbreviation} Starter`, '22')], bench: [line(`${abbreviation}2`, `${abbreviation} Bench`, '9')], did_not_play: [],
  totals: { min: '240', pts: String(score), fg: '40-85', fg3: '12-30', ft: '10-12', reb: '40', ast: '22', tov: '10', stl: '6', blk: '4', oreb: '9', dreb: '31' },
  shooting: { fg_pct: '47', fg3_pct: '40', ft_pct: '83', points_in_paint: '40', fast_break_points: '12' },
})
const BOX_G1 = {
  game_id: 'g1', status: 'final', status_detail: 'Final', start_time: '2026-10-19T23:00:00Z', broadcast: '', venue: 'Rocket Arena', periods: ['1', '2', '3', '4'],
  away: side('BOS', 101, false), home: side('CLE', 110, true),
  plays: [
    { id: 'p1', period: 4, clock: '0:30', text: 'CLE Starter makes layup', team_id: 'CLE', scoring: true, points: 2, away_score: 99, home_score: 108, kind: 'score' },
    { id: 'p2', period: 4, clock: '0:00', text: 'End of game', team_id: '', scoring: false, points: 0, away_score: 101, home_score: 110, kind: 'period' },
  ],
}

const slateLine = (id: string, name: string, pts: number) => ({
  player_id: id, name, position: 'G', team_abbr: 'CLE', team_logo: '', opponent_abbr: 'BOS', is_home: true, game_id: 'g1', game_status: 'final',
  min: '30', pts: String(pts), reb: '5', ast: '4', stl: '1', blk: '0', tov: '2', fg: '8-15', fg3: '2-5', ft: '4-4',
  stats: { PTS: pts, REB: 5, AST: 4, STL: 1, BLK: 0, TO: 2, MIN: 30 }, fantasy_team: null, fantasy_team_name: null,
})
const VALUES = {
  date: '2026-10-19', complete: true, games_counted: 1, categories: ['PTS', 'REB', 'AST', 'STL', 'BLK', 'TO'], reverse_categories: ['TO'],
  players: [slateLine('a', 'Alpha One', 40), slateLine('b', 'Beta Two', 25), slateLine('c', 'Gamma Three', 12)],
}

const INJURIES = [
  { game: '07:00(ET) BOS@CHA', team: 'Charlotte Hornets', player: 'Michael Ajayi', status: 'Out', injury: 'G League-Two-Way', last_update: '2026-11-05T22:00:00Z', game_time_utc: '2026-11-06T00:00:00Z' },
  { game: '', team: 'Boston Celtics', player: 'Jayson Tatum', status: 'Questionable', injury: 'Ankle', last_update: '2026-11-04T22:00:00Z' },
]

test('Injuries: filters stay when the page switches between table and cards', async ({ page }) => {
  await mockApi(page, {
    '/nba-teams/': NBA_TEAMS,
    '/injuries/notifications': [],
    '/injuries/status': null,
    '/injuries': INJURIES,
    '/injuries/badges': { date: '2026-11-05', badges: [] },
  })
  const wide = { width: 1280, height: 800 }
  const narrow = { width: 390, height: 800 }
  const search = page.getByPlaceholder(/search player/i)
  const cards = page.locator('.mr-nba-inj')
  const tatumRow = page.getByRole('row').filter({ hasText: 'Jayson Tatum' })
  const ajayi = page.getByText('Michael Ajayi').filter({ visible: true })

  await page.setViewportSize(wide)
  await page.goto('/injuries?ff=mobile')
  await expect(ajayi).toBeVisible()
  await search.fill('a')
  await page.getByRole('button', { name: 'All Teams' }).click()
  await page.getByRole('checkbox', { name: 'Boston Celtics' }).check()
  await page.keyboard.press('Escape')
  await expect(ajayi).toHaveCount(0)

  await page.setViewportSize(narrow)
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('Jayson Tatum')
  await expect(search).toHaveValue('a')

  await page.setViewportSize(wide)
  await expect(tatumRow).toBeVisible()
  await expect(ajayi).toHaveCount(0)
  await expect(search).toHaveValue('a')

  // Leaving the page still starts it over.
  await page.getByRole('link', { name: 'Fantasy League' }).first().click()
  await expect(search).toHaveCount(0)
  await page.goBack()
  await expect(ajayi).toBeVisible()
  await expect(search).toHaveValue('')
})

test('Injuries: report and ESPN player photos, with initials when a player cannot be matched', async ({ page }) => {
  const phone = isMobile(page)
  await mockApi(page, {
    '/nba-teams/': NBA_TEAMS,
    '/injuries/notifications': [],
    '/injuries/status': null,
    '/injuries': INJURIES,
    '/injuries/badges': {
      date: '2026-11-05',
      badges: [{ player: 'LeBron James', team: 'LAL', team_name: 'Los Angeles Lakers', status: 'Out', source: 'espn', injury: '', reason: 'no_game' }],
    },
    '/players/': {
      players: [
        { player_id: 999, player_name: 'Jayson Tatum Jr.', pro_team: 'LAL', positions: ['SF'] },
        { player_id: 4065648, player_name: 'Jayson Tatum', pro_team: 'BOS', positions: ['SF'] },
        { player_id: 1966, player_name: 'LeBron James', pro_team: 'LAL', positions: ['SF'] },
      ],
      total_count: 3, has_more: false, page: 1, limit: 1200,
    },
  })
  await page.route(/a\.espncdn\.com\/combiner\/i\?img=\/i\/headshots\/nba\/players\/full\//, route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="16" fill="navy"/></svg>',
  }))
  if (phone) await page.setViewportSize({ width: 320, height: 664 })
  await page.goto(`/injuries${phone ? '?ff=mobile' : ''}`)
  const reportRows = phone ? page.locator('.mr-nba-inj') : page.getByRole('row')
  const tatumPhoto = reportRows.filter({ hasText: 'Jayson Tatum' }).locator('img[src*="/headshots/"]')
  await expect(tatumPhoto).toHaveAttribute('src', /\/4065648\.png/)
  const noPhoto = reportRows.filter({ hasText: 'Michael Ajayi' })
  await expect(noPhoto.getByText('MA', { exact: true })).toBeVisible()
  await expect(noPhoto.locator('img[src*="/headshots/"]')).toHaveCount(0)
  const espnPhoto = page.getByTestId('espn-status-section').locator('img[src*="/headshots/"]')
  await expect(espnPhoto).toHaveAttribute('src', /\/1966\.png/)
  await expect(espnPhoto).toBeVisible()
  await expectNoHorizontalScroll(page)
})

test('Injuries: dark desktop report and notifications have consistent dividers', async ({ page }) => {
  test.skip(isMobile(page), 'desktop layout only')
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
  const report = [...INJURIES, { ...INJURIES[1]!, player: 'Another Player' }]
  await mockApi(page, {
    '/injuries/notifications': report.map(row => ({
      type: 'added', player: row.player, team: row.team, new_status: row.status, timestamp: row.last_update,
    })),
    '/injuries/status': null,
    '/injuries': report,
    '/nba-teams/': NBA_TEAMS,
  })
  await page.goto('/injuries')
  const rows = page.locator('tbody tr')
  await expect(page.locator('html')).toHaveClass(/\bdark\b/)
  await expect(rows).toHaveCount(3)
  // The table draws each divider on the top edge of the row below it.
  await expect(rows.first()).toHaveCSS('border-top-width', '0px')
  await expect(rows.nth(1)).toHaveCSS('border-top-width', '1px')
  await expect(rows.last()).toHaveCSS('border-top-width', '1px')
  const firstColor = await rows.nth(1).evaluate(row => getComputedStyle(row).borderTopColor)
  await expect(rows.last()).toHaveCSS('border-top-color', firstColor, { timeout: 1000 })
  await expect(page.locator('tbody')).not.toHaveCSS('background-color', firstColor)

  const notices = page.getByRole('list').filter({ hasText: 'Another Player' }).getByRole('listitem')
  await expect(notices).toHaveCount(3)
  for (const index of [0, 1]) {
    await expect(notices.nth(index)).toHaveCSS('border-bottom-width', '1px')
    await expect(notices.nth(index)).toHaveCSS('border-bottom-color', firstColor)
  }
  await expect(notices.last()).toHaveCSS('border-bottom-width', '0px')
})

test('Injuries: new entries and status changes are tinted for 30 seconds', async ({ page }) => {
  const phone = isMobile(page)
  await page.clock.install({ time: new Date('2026-11-05T22:00:00Z') })
  await page.addInitScript(() => {
    class MockInjuryStream extends EventTarget {
      private report = () => this.dispatchEvent(new MessageEvent('fetch_update', {
        data: JSON.stringify({ report_time: new Date().toISOString() }),
      }))

      constructor() {
        super()
        window.addEventListener('mock-injury-report', this.report)
      }

      close() {
        window.removeEventListener('mock-injury-report', this.report)
      }
    }
    Object.defineProperty(window, 'EventSource', { value: MockInjuryStream })
  })

  const baseline = INJURIES[1]!
  const unchanged = INJURIES[0]!
  const firstBatch = [
    { ...INJURIES[0]!, player: 'First Arrival' },
    { ...INJURIES[0]!, player: 'Second Arrival' },
  ]
  let report = [baseline, unchanged]
  await mockApi(page, {
    '/injuries/notifications': [],
    '/injuries/status': { last_report_time: baseline.last_update },
    '/injuries': (route: Route) => route.fulfill({ json: report }),
    '/injuries/badges': { date: '2026-11-05', badges: [] },
    '/nba-teams/': NBA_TEAMS,
  })
  const publish = () => page.evaluate(() => window.dispatchEvent(new Event('mock-injury-report')))

  await page.goto(`/injuries${phone ? '?ff=mobile' : ''}`)
  const rows = phone ? page.locator('.mr-nba-inj') : page.getByRole('row')
  const existing = rows.filter({ hasText: baseline.player })
  const untouched = rows.filter({ hasText: unchanged.player })
  const highlighted = page.locator(phone ? '.mr-nba-inj[data-recently-updated]' : 'tr[data-recently-updated]')
  await expect(existing).toBeVisible()
  await expect(highlighted).toHaveCount(0)
  const restColor = await existing.evaluate(row => getComputedStyle(row).backgroundColor)

  report = [{ ...baseline, status: 'Out' }, unchanged, ...firstBatch]
  await publish()
  await expect(existing).toContainText('Out')
  await expect(existing).toHaveAttribute('data-recently-updated', 'true')
  await expect(existing).not.toHaveCSS('background-color', restColor)
  await expect(untouched).not.toHaveAttribute('data-recently-updated', 'true')
  await expect(highlighted).toHaveCount(3)
  await expect(highlighted.filter({ hasText: 'First Arrival' })).not.toHaveCSS('background-color', restColor)

  await page.clock.fastForward(15_000)
  report = [{ ...baseline, status: 'Available' }, unchanged, ...firstBatch]
  await publish()
  await expect(existing).toContainText('Available')

  await page.clock.fastForward(15_000)
  await expect(highlighted).toHaveCount(1)
  await expect(highlighted).toContainText(baseline.player)
  await expect(rows.filter({ hasText: 'First Arrival' })).toHaveCSS('background-color', restColor)

  await page.clock.fastForward(15_000)
  await expect(highlighted).toHaveCount(0)
  await expect(existing).toHaveCSS('background-color', restColor)
  await expectNoHorizontalScroll(page)
})

test.describe('phone NBA pages', () => {
  test.skip(({ page }) => !isMobile(page), 'phone only')

  test.beforeEach(async ({ page }) => {
    await mockApi(page, {
      '/nba-teams/1/depthchart': DEPTH,
      '/nba-teams': NBA_TEAMS,
      '/nba/season': { start: '2026-10-01', end: '2027-04-30' },
      '/nba/games/g1/boxscore': BOX_G1,
      '/nba/scoreboard/values': VALUES,
      '/nba/scoreboard': SCOREBOARD,
      '/injuries/notifications': [],
      '/injuries/status': null,
      '/injuries': INJURIES,
    })
  })

  test('NBA Teams: pick a team, depth chart, Exclude chips, schedule', async ({ page }) => {
    await page.goto('/nba-teams?ff=mobile')
    await expect(page.getByTestId('mobile-nba-teams')).toBeVisible()
    await page.getByRole('button', { name: /NBA team/ }).click()
    await expect(page.getByRole('option', { name: 'Los Angeles Lakers' }).locator('img')).toHaveAttribute('src', /teamlogos\/nba\/500\/lal\.png/)
    await page.getByRole('option', { name: 'Los Angeles Lakers' }).click()
    await expect(page).toHaveURL(/team=1/)
    await expect(page.getByRole('button', { name: /NBA team/ }).locator('img')).toHaveAttribute('src', /lal\.png/)
    await expect(page.getByRole('heading', { name: 'Depth chart' })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const depth = page.getByRole('table', { name: 'Depth chart' })
    await expect(depth.getByRole('columnheader')).toHaveText(['POSITION', 'STARTER', '2ND', '3RD', '4TH', '5TH'])
    await expect(depth.getByText('Jarrett Allen')).toBeVisible()
    await expect(depth.getByText('Questionable')).toBeVisible()
    await page
      .getByRole('group', { name: 'Hide injury status' })
      .getByRole('button', { name: 'Questionable', exact: true })
      .click()
    await expect(depth.getByText('Jarrett Allen')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'LAL schedule' })).toBeVisible()
    await expect(page.getByText('Games left')).toBeVisible()
    await expectNoHorizontalScroll(page)
  })

  test('Box Scores: night leaders above games, spoiler toggle, box score below games', async ({ page }) => {
    await page.goto('/box-scores?ff=mobile')
    await expect(page.getByTestId('mobile-box-scores')).toBeVisible()
    const games = page.getByRole('group', { name: 'Games' })
    const cards = games.getByRole('button')
    await expect(cards).toHaveCount(2)
    await expect(cards.first()).toContainText('110')
    await page.getByRole('radio', { name: /No spoilers/ }).click()
    await expect(cards.first()).not.toContainText('110')
    await expect(page.getByRole('radio', { name: 'Full box' })).toHaveAttribute('aria-checked', 'false')
    await page.getByRole('radio', { name: 'Full box' }).click()
    await cards.first().click()
    await expect(page).toHaveURL(/game=g1/)
    const leaders = page.getByRole('region', { name: 'Night leaders' })
    const panel = page.locator('#mr-nba-box-panel')
    await expect(leaders).toBeVisible()
    const pbp = panel.getByText('Play-by-play', { exact: true })
    await expect(pbp).toBeVisible()
    const [leadersBox, gamesBox, tabsBox, pbpBox] = await Promise.all([
      leaders.boundingBox(), games.boundingBox(), panel.getByRole('tablist', { name: 'Team' }).boundingBox(), pbp.boundingBox(),
    ])
    expect(leadersBox!.y + leadersBox!.height).toBeLessThanOrEqual(gamesBox!.y)
    expect(gamesBox!.y + gamesBox!.height).toBeLessThanOrEqual(tabsBox!.y)
    expect(tabsBox!.y + tabsBox!.height).toBeLessThanOrEqual(pbpBox!.y)
    await page.getByRole('button', { name: 'Next day' }).click()
    await expect(page).toHaveURL(/date=2026-10-20/)
    await expectNoHorizontalScroll(page)
  })

  test('Season Schedule: window chips, tonight, Who plays when, density table', async ({ page }) => {
    await page.goto('/schedule?ff=mobile')
    await expect(page.getByTestId('mobile-schedule')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Games per night' })).toBeVisible()
    await page.getByRole('button', { name: '28 days' }).click()
    await expect(page.getByRole('button', { name: '28 days' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('heading', { name: 'Who plays when' })).toBeVisible()
    await page.getByRole('button', { name: /Trace \w+ across the window/ }).first().click()
    await expect(page.getByRole('status')).toContainText('Tracing')
    await page.getByRole('radio', { name: 'Weeks' }).click()
    await expect(page.getByRole('table', { name: 'Games per week' })).toBeVisible()
    await page.getByRole('radio', { name: 'Months' }).click()
    await expect(page.getByRole('table', { name: 'Games per month' })).toBeVisible()
    await expectNoHorizontalScroll(page)
  })

  test('Injuries: cards, status filter sheet (back closes), scope-less without a team, sort', async ({ page }) => {
    await page.goto('/injuries?ff=mobile')
    await expect(page.getByTestId('mobile-injuries')).toBeVisible()
    const cards = page.locator('.mr-nba-inj')
    await expect(cards).toHaveCount(2)
    await expect(cards.first()).toContainText('Michael Ajayi')
    await expect(page.getByText('Showing 2 of 2 player(s)')).toBeVisible()
    await page.getByRole('button', { name: /Filter statuses/ }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('checkbox', { name: 'Questionable' }).check()
    await page.goBack()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(cards).toHaveCount(1)
    await expect(cards.first()).toContainText('Jayson Tatum')
    await page.getByRole('searchbox', { name: 'Search player' }).fill('zzz')
    await expect(page.getByText('No results match your filters')).toBeVisible()
    await expectNoHorizontalScroll(page)
  })
})

test('desktop: NBA pages keep today\'s layout', async ({ page }) => {
  test.skip(isMobile(page), 'desktop only')
  await page.goto('/schedule?ff=mobile')
  await expect(page.getByTestId('mobile-schedule')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Season schedule' })).toBeVisible()
})
