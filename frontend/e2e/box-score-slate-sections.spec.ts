import { readFileSync } from 'node:fs'
import type { Locator, Route } from '@playwright/test'
import type { BoxPlayerLine, BoxTeamBox, GameBoxScore, SlateLine } from '../src/types/boxScore'
import type { TeamDepthChart } from '../src/types/api'
import { gameAsPlayer } from '../src/components/boxScores/slateValues'
import { mockApi } from './support/mockApi'
import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'

const DATE = '2026-11-18'
const BOX = JSON.parse(readFileSync(new URL('../src/components/boxScores/__tests__/fixtures/boxscore-401910007.json', import.meta.url), 'utf8')) as GameBoxScore
const MY_PLAYER = BOX.away.bench.find(player => player.name === 'Olivier-Maxence Prosper')!
const BENCH_PLAYER = BOX.away.starters.find(player => player.name === 'Cam Spencer')!
const FREE_AGENT = BOX.home.starters.find(player => player.name === 'Donovan Mitchell')!
const CATEGORY_LABELS = ['FG', 'FT', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS']

function slateLine(player: BoxPlayerLine, team: BoxTeamBox, opponent: BoxTeamBox, owned: boolean, started: boolean): SlateLine {
  const [FGM, FGA] = player.fg.split('-').map(Number)
  const [FTM, FTA] = player.ft.split('-').map(Number)
  const [threeMade] = player.fg3.split('-').map(Number)
  return {
    ...player,
    team_abbr: team.abbreviation, team_logo: team.logo, opponent_abbr: opponent.abbreviation, is_home: team === BOX.home,
    game_id: BOX.game_id, game_status: 'final',
    fantasy_team: owned ? 'MYT' : null,
    fantasy_team_name: owned ? 'My Fantasy Team' : null,
    started: owned ? started : null, lineup_slot: owned ? started ? 'UTIL' : 'BE' : null,
    stats: {
      MIN: Number(player.min), PTS: Number(player.pts), REB: Number(player.reb), AST: Number(player.ast),
      STL: Number(player.stl), BLK: Number(player.blk), '3PM': threeMade, FGM, FGA, FTM, FTA,
      'FG%': FGA ? FGM / FGA : 0, 'FT%': FTA ? FTM / FTA : 0,
    },
  }
}

const SLATE_LINES = [
  slateLine(MY_PLAYER, BOX.away, BOX.home, true, true),
  slateLine(BENCH_PLAYER, BOX.away, BOX.home, true, false),
  slateLine(FREE_AGENT, BOX.home, BOX.away, false, false),
]
const POOL = SLATE_LINES.map(line => ({
  ...gameAsPlayer(line.stats, { id: line.player_id, name: line.name, team: line.team_abbr, position: line.position }),
  team_id: line.fantasy_team ? 1 : 0,
  status: line.fantasy_team ? 'ONTEAM' : 'FREEAGENT',
}))
const BASE = {
  '/nba/season': { start: '2026-10-01', end: '2027-04-30' },
  '/players': { players: POOL, total_count: POOL.length, page: 1, limit: 1200, has_more: false },
  '/teams/': [{ team_id: 1, team_name: 'My Fantasy Team', abbrev: 'MYT' }],
  '/teams/1/roster-day': {
    team_id: 1, date: DATE, moves: [],
    players: SLATE_LINES.filter(line => line.fantasy_team).map(line => ({
      player_id: Number(line.player_id), player_name: line.name, pro_team: line.team_abbr,
      positions: [line.position], lineup_slot: line.lineup_slot, status: 'played', added: false, dropped: false,
    })),
  },
  '/nba/scoreboard/values': {
    date: DATE, complete: true, games_counted: 1, categories: ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'], reverse_categories: [],
    players: SLATE_LINES, fantasy_players: Object.fromEntries(SLATE_LINES.map(line => [line.player_id, line])),
  },
}

function scheduledSide(side: BoxTeamBox): BoxTeamBox {
  return { ...side, score: null, winner: false, starters: [], bench: [], did_not_play: [], linescores: [] }
}

function depthChart(team: BoxTeamBox, players: TeamDepthChart['positions'][number]['players']): TeamDepthChart {
  return {
    team_id: team.team_id, team_name: team.name, team_abbreviation: team.abbreviation, team_logo: team.logo, record: team.record,
    positions: [{ abbreviation: 'F', display_name: 'Forward', players }],
  }
}

function athlete(player: BoxPlayerLine, status?: 'Questionable' | 'Out') {
  return {
    id: player.player_id, display_name: player.name, short_name: player.name,
    ...(status ? { injury: { status, source: 'report' as const } } : {}),
  }
}

function rowCounts(items: Locator) {
  return items.evaluateAll(cells => {
    const counts = new Map<number, number>()
    for (const cell of cells) {
      const { top } = cell.getBoundingClientRect()
      counts.set(top, (counts.get(top) ?? 0) + 1)
    }
    return [...counts.values()]
  })
}

async function expectStatRows(line: Locator, expected: number[]) {
  expect(await rowCounts(line.locator('dl > div:visible'))).toEqual(expected)
}

async function expectThirdGamePeek(rail: Locator) {
  const { firstTwoFit, thirdVisible } = await rail.evaluate(el => {
    const viewport = el.getBoundingClientRect()
    const [first, second, third] = Array.from(el.children, tile => tile.getBoundingClientRect())
    return {
      firstTwoFit: first.left >= viewport.left && second.right <= viewport.right,
      thirdVisible: (viewport.right - third.left) / third.width,
    }
  })
  expect(firstTwoFit).toBe(true)
  expect(thirdVisible).toBeGreaterThanOrEqual(.3)
  expect(thirdVisible).toBeLessThanOrEqual(.4)
}

async function expectAlignedGameRows(games: Locator, expected: number[]) {
  await expect.poll(() => games.evaluate(grid => {
    const bounds = grid.getBoundingClientRect()
    const center = bounds.left + bounds.width / 2
    const rows = new Map<number, { left: number; right: number; count: number }>()
    for (const tile of grid.querySelectorAll('button')) {
      const { top, left, right } = tile.getBoundingClientRect()
      const row = rows.get(top)
      rows.set(top, {
        left: Math.min(left, row?.left ?? left),
        right: Math.max(right, row?.right ?? right),
        count: (row?.count ?? 0) + 1,
      })
    }
    const gameRows = [...rows.values()]
    const first = gameRows[0]
    return {
      counts: gameRows.map(row => row.count),
      centered: Boolean(first) && Math.abs((first.left + first.right) / 2 - center) < 1,
      aligned: gameRows.every(row => Math.abs(row.left - first.left) < 1),
    }
  })).toEqual({ counts: expected, centered: true, aligned: true })
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fw:myTeam.id', '1'))
  if (isMobile(page)) {
    await page.setViewportSize({ width: 320, height: 740 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
  }
})

test('compact game tiles show logos and scores without backgrounds and respect spoiler mode', async ({ page }) => {
  const live = { ...BOX, game_id: 'live', status: 'live', status_detail: 'Q3 4:18' }
  const upcoming = { ...BOX, game_id: 'upcoming', status: 'scheduled', away: scheduledSide(BOX.away), home: scheduledSide(BOX.home) }
  await page.clock.setFixedTime(new Date('2026-11-19T02:00:00Z'))
  await mockApi(page, {
    ...BASE,
    '/nba/scoreboard': { date: DATE, games: [BOX, live, upcoming] },
    [`/nba/games/${BOX.game_id}/boxscore`]: BOX,
  })
  await page.goto(`/box-scores?date=${DATE}&ff=mobile`)
  const tiles = page.getByRole('group', { name: 'Games' }).getByRole('button')
  await expect(tiles).toHaveCount(3)
  const finalTile = tiles.first()
  await expect(finalTile).toHaveAccessibleName(/Final · MEM 124 at CLE 121 · 2 from your team/)
  const tileBox = (await finalTile.boundingBox())!
  expect(tileBox.width).toBeLessThanOrEqual(176)
  expect(tileBox.height).toBeLessThanOrEqual(100)
  const logoSize = isMobile(page) ? 22 : 28
  const logos = finalTile.locator('.bxs-game-logo')
  await expect(logos).toHaveCount(2)
  for (const logo of await logos.all()) {
    await expect(logo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    const logoBox = (await logo.locator('img').boundingBox())!
    expect(logoBox.width).toBeGreaterThanOrEqual(20)
    expect(logoBox.width).toBeLessThanOrEqual(logoSize)
    expect(logoBox.height).toBe(logoSize)
  }
  const away = await finalTile.getByText('MEM', { exact: true }).boundingBox()
  const home = await finalTile.getByText('CLE', { exact: true }).boundingBox()
  const scoreLine = finalTile.locator('.bxs-game-score')
  await expect(scoreLine).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  const score = await scoreLine.boundingBox()
  expect(away).not.toBeNull()
  expect(home).not.toBeNull()
  expect(score).not.toBeNull()
  expect(away!.x + away!.width).toBeLessThan(score!.x)
  expect(score!.x + score!.width).toBeLessThan(home!.x)
  expect(await scoreLine.locator('span').evaluateAll(parts => parts.every(part => part.scrollWidth <= part.clientWidth))).toBe(true)
  await expect(finalTile.locator('.bxs-game-score [data-won]')).toHaveText('124')
  await expect(tiles.nth(1)).toHaveAccessibleName(/Q3 4:18 · MEM 124 at CLE 121/)
  await expect(tiles.last().getByText('vs', { exact: true })).toBeVisible()

  await page.getByRole(isMobile(page) ? 'radio' : 'button', { name: /No spoilers/ }).click()
  await expect(finalTile).toHaveAccessibleName(/Final · MEM at CLE · Score hidden/)
  await expect(finalTile.getByText('124')).toHaveCount(0)
  await expect(finalTile.locator('[data-won]')).toHaveCount(0)
  await expect(tiles.nth(1)).toHaveAccessibleName(/Live · MEM at CLE · Score hidden/)
  await expect(tiles.last().getByText('vs', { exact: true })).toBeVisible()
  await finalTile.click()
  await expect(finalTile).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(new RegExp(`game=${BOX.game_id}`))
  await expectNoHorizontalScroll(page)
})

test('desktop game rows align with the centered first row while mobile keeps one swipeable row', async ({ page }) => {
  const nextDate = '2026-11-19'
  const shortSlateDate = '2026-11-20'
  const twoGamesDate = '2026-11-21'
  const oneGameDate = '2026-11-22'
  const matchups = Array.from({ length: 10 }, (_, index) => ({
    ...BOX,
    game_id: `matchup-${index + 1}`,
    status: 'scheduled',
    away: { ...scheduledSide(BOX.away), abbreviation: `T${index + 1}` },
    home: scheduledSide(BOX.home),
  }))
  await mockApi(page, {
    ...BASE,
    '/nba/scoreboard': async (route: Route) => {
      const date = new URL(route.request().url()).searchParams.get('date')
      const counts: Record<string, number> = { [nextDate]: 9, [shortSlateDate]: 3, [twoGamesDate]: 2, [oneGameDate]: 1 }
      const count = counts[date ?? ''] ?? 10
      await route.fulfill({ json: { date, games: matchups.slice(0, count) } })
    },
  })
  await page.goto(`/box-scores?date=${DATE}&ff=mobile`)
  const games = page.getByRole('group', { name: 'Games' })
  const tiles = games.getByRole('button')
  const guide = page.locator('.bxs-game-guide')
  const more = guide.getByRole('button', { name: /Swipe for more games/ })
  await expect(tiles).toHaveCount(10)

  if (isMobile(page)) {
    expect(await rowCounts(tiles)).toEqual([10])
    await expectThirdGamePeek(games)
    await expect(guide.getByText('10 games', { exact: true })).toBeVisible()
    await expect(more).toBeVisible()
    const hintBounds = (await more.boundingBox())!
    const railBounds = (await games.boundingBox())!
    expect(hintBounds.y + hintBounds.height).toBeLessThanOrEqual(railBounds.y)
    expect(hintBounds.x).toBeGreaterThan(railBounds.x + railBounds.width / 2)

    await more.tap()
    await expect.poll(() => games.evaluate(rail => {
      const bounds = rail.getBoundingClientRect()
      const next = rail.children[2].getBoundingClientRect()
      return next.left >= bounds.left && next.right <= bounds.right
    })).toBe(true)
    await expect(games.getByRole('button', { pressed: true })).toHaveCount(0)
    await expect(page).not.toHaveURL(/[?&]game=/)

    await games.evaluate(rail => rail.scrollTo({ left: rail.scrollWidth, behavior: 'instant' }))
    await expect(more).toHaveCount(0)
    await expect(guide.getByText('10 games', { exact: true })).toBeVisible()
    await games.evaluate(rail => rail.scrollTo({ left: 0, behavior: 'instant' }))
    await expect(more).toBeVisible()
    await games.evaluate(rail => rail.scrollTo({ left: rail.scrollWidth, behavior: 'instant' }))
    await page.getByRole('button', { name: 'Next day' }).click()
    await expect(tiles).toHaveCount(9)
    await expect(guide.getByText('9 games', { exact: true })).toBeVisible()
    await expect(more).toBeVisible()
    await page.getByRole('button', { name: 'Next day' }).click()
    await expect(tiles).toHaveCount(3)
    await expect(guide.getByText('3 games', { exact: true })).toBeVisible()
    await page.setViewportSize({ width: 430, height: 740 })
    await expectThirdGamePeek(games)
    await page.setViewportSize({ width: 320, height: 740 })
    for (const count of [2, 1]) {
      await page.getByRole('button', { name: 'Next day' }).click()
      await expect(tiles).toHaveCount(count)
      const { overflow, widths, expectedWidth } = await games.evaluate(el => {
        const { paddingLeft, paddingRight, columnGap } = getComputedStyle(el)
        const widths = Array.from(el.children, tile => tile.getBoundingClientRect().width)
        const available = el.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
        return {
          overflow: el.scrollWidth - el.clientWidth,
          widths,
          expectedWidth: (available - parseFloat(columnGap) * (widths.length - 1)) / widths.length,
        }
      })
      expect(overflow).toBe(0)
      for (const width of widths) expect(Math.abs(width - expectedWidth)).toBeLessThan(1)
      await expect(guide).toHaveCount(0)
    }
    await expectNoHorizontalScroll(page)
    return
  }

  await expect(guide).toHaveCount(0)
  await expectAlignedGameRows(games, [5, 5])
  await page.setViewportSize({ width: 900, height: 800 })
  await expectAlignedGameRows(games, [4, 3, 3])
  await page.setViewportSize({ width: 768, height: 800 })
  await expectAlignedGameRows(games, [3, 3, 2, 2])
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(tiles).toHaveCount(9)
  await expectAlignedGameRows(games, [5, 4])
  await expect(tiles.locator('.bxs-game-team:first-child .bxs-game-abbr')).toHaveText(matchups.slice(0, 9).map(game => game.away.abbreviation))
  await page.getByRole('button', { name: 'Next day' }).click()
  await expectAlignedGameRows(games, [3])
  await expectNoHorizontalScroll(page)
})

test('slate panels keep roster stats, spoilers, and both leaderboards usable', async ({ page }) => {
  const mobile = isMobile(page)
  const totalPoints = Number(MY_PLAYER.pts) + Number(BENCH_PLAYER.pts)
  const averagePoints = totalPoints / 2
  const averageRebounds = (Number(MY_PLAYER.reb) + Number(BENCH_PLAYER.reb)) / 2
  let rankingsRequests = 0
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/rankings') rankingsRequests++
  })
  await page.clock.setFixedTime(new Date('2026-11-19T04:30:00Z'))
  await mockApi(page, {
    ...BASE,
    '/nba/scoreboard': { date: DATE, games: [BOX] },
    [`/nba/games/${BOX.game_id}/boxscore`]: BOX,
    '/rankings': {
      categories: ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'],
      totals_rankings: [],
      averages_rankings: [
        { team: { team_id: 1 }, gp: 80, stats: { PTS: averagePoints + 3, 'FG%': .48, REB: averageRebounds / 2 } },
        { team: { team_id: 2 }, gp: 100, pts: averagePoints - 5, fg_percentage: .5, reb: averageRebounds / 2 },
      ],
    },
  })
  await page.goto(`/box-scores?date=${DATE}&ff=mobile`)
  await page.getByRole(mobile ? 'radio' : 'button', { name: /No spoilers/ }).click()

  const leaders = page.getByRole('region', { name: 'Night leaders' })
  const my = page.getByRole('region', { name: 'My players' })
  const games = page.getByRole('group', { name: 'Games' })
  await expect(leaders).toBeVisible()
  await expect(my).toBeVisible()
  const [leadersBounds, myBounds, gamesBounds] = await Promise.all([
    leaders.boundingBox(), my.boundingBox(), games.boundingBox(),
  ])
  expect(leadersBounds!.y + leadersBounds!.height).toBeLessThanOrEqual(myBounds!.y)
  expect(myBounds!.y + myBounds!.height).toBeLessThanOrEqual(gamesBounds!.y)

  await my.getByRole('button', { name: /My players.*Contains spoilers/ }).click()
  const summaryToggle = my.getByRole('group', { name: 'Slate summary view' })
  await expect(my.getByText('Stats hidden').first()).toBeVisible()
  await expect(my.getByRole('group', { name: `${MY_PLAYER.name} line` })).toHaveCount(0)
  await expect(summaryToggle).toHaveCount(0)
  await my.getByRole('button', { name: 'Show results' }).click()
  const line = my.getByRole('group', { name: `${MY_PLAYER.name} line` })
  const benchLine = my.getByRole('group', { name: `${BENCH_PLAYER.name} line` })
  await expect(my.getByRole('button', { name: /^(All stats|8 categories)$/ })).toHaveCount(0)
  for (const playerLine of [line, benchLine]) {
    await expect(playerLine.locator('dt')).toHaveText(['MIN', 'USG%', ...CATEGORY_LABELS])
    await expectStatRows(playerLine, mobile ? [5, 5] : [10])
  }
  await expect(line.getByText(MY_PLAYER.usg)).toBeVisible()
  expect(await line.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  const totals = my.getByRole('group', { name: 'Combined box line for my players this slate' })
  const average = my.getByRole('group', { name: 'Average box line for my players this slate' })
  const comparison = my.getByRole('group', { name: 'Color VS', exact: true })
  const advanced = my.getByRole('switch', { name: 'Advanced', exact: true })
  const thumbIsOnRight = () => advanced.locator('.bxs-slate-advanced-track').evaluate(track => {
    const thumb = track.firstElementChild!.getBoundingClientRect()
    const bounds = track.getBoundingClientRect()
    return thumb.left + thumb.width / 2 > bounds.left + bounds.width / 2
  })
  await expect(comparison).toHaveCount(0)
  await expect(advanced).toHaveCount(0)
  await expect(summaryToggle.getByRole('button', { name: 'Total', pressed: true })).toBeVisible()
  await expect(totals.locator('dt')).toHaveText(CATEGORY_LABELS)
  await expectStatRows(totals, mobile ? [4, 4] : [8])
  await expect(totals.getByText('PTS', { exact: true }).locator('..').locator('dd')).toHaveText(String(totalPoints))
  const tile = (grid: Locator, stat: string) => grid.locator('dt').getByText(stat, { exact: true }).locator('..')
  const shooting = (['fg', 'ft'] as const).map(stat => {
    const [myMade, myAttempts] = MY_PLAYER[stat].split('-').map(Number)
    const [benchMade, benchAttempts] = BENCH_PLAYER[stat].split('-').map(Number)
    return [stat.toUpperCase(), `${(100 * (myMade + benchMade) / (myAttempts + benchAttempts)).toFixed(1)}%`] as const
  })
  for (const [stat, percentage] of shooting) {
    await expect(tile(totals, stat).locator('.bxs-stat-value')).toHaveText(percentage)
  }
  const background = (cell: Locator) => cell.evaluate(el => getComputedStyle(el).backgroundColor)
  await expect(totals.locator('[data-z-heat]')).toHaveCount(0)
  const totalBackgrounds = await totals.locator('dl > div').evaluateAll(cells => cells.map(cell => getComputedStyle(cell).backgroundColor))
  expect(new Set(totalBackgrounds).size).toBe(1)
  await expect(tile(line, 'PTS')).toHaveAttribute('data-z-heat', 'below')
  await expect(tile(line, 'AST')).toHaveAttribute('data-z-heat', 'below')
  await expect(tile(line, 'REB')).not.toHaveAttribute('data-z-heat')
  await expect(tile(benchLine, '3PM')).toHaveAttribute('data-z-heat', 'above')
  const pointsHeat = await background(tile(line, 'PTS'))
  expect(pointsHeat).not.toBe(await background(tile(line, 'AST')))
  expect(pointsHeat).not.toBe(await background(tile(line, 'MIN')))
  expect(await background(tile(benchLine, '3PM'))).not.toBe(pointsHeat)
  expect(await background(tile(line, 'USG%'))).toBe(await background(tile(line, 'MIN')))
  const [fgMade, fgAttempts] = MY_PLAYER.fg.split('-').map(Number)
  const fgCell = tile(line, 'FG')
  await expect(fgCell).toHaveAttribute('title', /^FG Z-score /)
  await expect(fgCell.locator('.bxs-stat-value, .bxs-stat-note')).toHaveText([`${(100 * fgMade / fgAttempts).toFixed(1)}%`, MY_PLAYER.fg])
  await summaryToggle.getByRole('button', { name: 'Average' }).click()
  await expect(average.locator('dt')).toHaveText(CATEGORY_LABELS)
  await expectStatRows(average, mobile ? [4, 4] : [8])
  for (const [stat, percentage] of shooting) {
    await expect(tile(average, stat).locator('.bxs-stat-value')).toHaveText(percentage)
  }
  const pointsCell = average.getByText('PTS', { exact: true }).locator('..')
  await expect(pointsCell.locator('.bxs-stat-value')).toHaveText(String(averagePoints))
  const plainColor = await pointsCell.evaluate(cell => getComputedStyle(cell).backgroundColor)
  await expect(advanced).not.toBeChecked()
  const advancedLabel = (await advanced.getByText('Advanced', { exact: true }).boundingBox())!
  const advancedTrack = (await advanced.locator('.bxs-slate-advanced-track').boundingBox())!
  expect(advancedLabel.x + advancedLabel.width).toBeLessThan(advancedTrack.x)
  const viewToggle = (await summaryToggle.boundingBox())!
  expect(Math.abs(advancedTrack.x + advancedTrack.width - viewToggle.x - viewToggle.width)).toBeLessThan(1)
  await expect.poll(thumbIsOnRight).toBe(false)
  await expect(comparison).toHaveCount(0)
  await expect(average.locator('.bxs-stat-benchmark, [data-comparison]')).toHaveCount(0)
  expect(rankingsRequests).toBe(0)
  await advanced.press('Space')
  await expect(advanced).toBeChecked()
  await expect.poll(thumbIsOnRight).toBe(true)
  await expect(my.getByText('Color VS', { exact: true })).toBeVisible()
  await expect(comparison.getByRole('button', { name: 'League', pressed: true })).toBeVisible()
  const pointsBenchmarks = pointsCell.locator('.bxs-stat-benchmark')
  await expect(pointsBenchmarks).toHaveText([`League avg ${averagePoints - 1}`, `My avg ${averagePoints + 3}`])
  await expect(pointsBenchmarks.first()).toHaveCSS('font-size', '10px')
  await expect(pointsBenchmarks.last()).toHaveCSS('font-size', '9px')
  await expect(average.getByText('FG', { exact: true }).locator('..').locator('.bxs-stat-benchmark'))
    .toHaveText(['League avg 49.0%', 'My avg 48.0%'])
  const blocksCell = average.getByText('BLK', { exact: true }).locator('..')
  await expect(blocksCell.locator('.bxs-stat-benchmark')).toHaveText(['League avg —', 'My avg —'])
  await expect(blocksCell).not.toHaveAttribute('data-comparison')
  await expect(blocksCell.locator('.bxs-stat-benchmark').first()).toHaveCSS('font-size', '10px')
  await expect(pointsCell).toHaveAttribute('data-comparison', 'above')
  const aboveColor = await pointsCell.evaluate(cell => getComputedStyle(cell).backgroundColor)
  const reboundsCell = average.getByText('REB', { exact: true }).locator('..')
  await expect(reboundsCell).toHaveAttribute('data-comparison', 'above')
  expect(await reboundsCell.evaluate(cell => getComputedStyle(cell).backgroundColor)).not.toBe(aboveColor)
  if (mobile) {
    const benchmarkRows = average.locator('.bxs-stat-benchmark')
    await expect(benchmarkRows).toHaveCount(CATEGORY_LABELS.length * 2)
    const layoutIssues = () => benchmarkRows.evaluateAll(rows => rows.flatMap(row => {
      const label = row.querySelector('span')!.getBoundingClientRect()
      const value = row.querySelector('strong')!.getBoundingClientRect()
      const stacked = label.top < value.top
      const overflow = row.scrollWidth - row.clientWidth
      return stacked && overflow <= 0 ? [] : [{
        category: row.parentElement?.querySelector('dt')?.textContent,
        benchmark: row.textContent,
        stacked,
        overflow,
      }]
    }))
    expect(await layoutIssues()).toEqual([])
    const largerText = await page.addStyleTag({ content: 'html { font-size: 150%; }' })
    expect(await layoutIssues(), 'benchmark layout with larger text').toEqual([])
    await largerText.evaluate(style => {
      style.parentNode?.removeChild(style)
    })
  }
  await comparison.getByRole('button', { name: 'My team' }).click()
  await expect(pointsCell).toHaveAttribute('data-comparison', 'below')
  expect(await pointsCell.evaluate(cell => getComputedStyle(cell).backgroundColor)).not.toBe(aboveColor)
  await expect(pointsBenchmarks).toHaveText([`League avg ${averagePoints - 1}`, `My avg ${averagePoints + 3}`])
  await expect(pointsBenchmarks.first()).toHaveCSS('font-size', '9px')
  await expect(pointsBenchmarks.last()).toHaveCSS('font-size', '10px')
  await advanced.click()
  await expect(advanced).not.toBeChecked()
  await expect.poll(thumbIsOnRight).toBe(false)
  await expect(comparison).toHaveCount(0)
  await expect(average.locator('.bxs-stat-benchmark, [data-comparison]')).toHaveCount(0)
  expect(await pointsCell.evaluate(cell => getComputedStyle(cell).backgroundColor)).toBe(plainColor)
  await advanced.click()
  await expect(comparison.getByRole('button', { name: 'My team', pressed: true })).toBeVisible()
  await expect(line.getByText('USG%')).toBeVisible()
  await my.getByRole('button', { name: 'Active lineup' }).click()
  await expect(my.getByRole('link', { name: BENCH_PLAYER.name })).toHaveCount(0)
  await expect(summaryToggle.getByRole('button', { name: 'Average', pressed: true })).toBeVisible()
  await expect(pointsCell.locator('.bxs-stat-value')).toHaveText(MY_PLAYER.pts)
  await expect(comparison.getByRole('button', { name: 'My team', pressed: true })).toBeVisible()
  await summaryToggle.getByRole('button', { name: 'Total' }).click()
  await expect(totals.getByText('PTS', { exact: true }).locator('..').locator('dd')).toHaveText(MY_PLAYER.pts)
  await expect(comparison).toHaveCount(0)
  await expect(advanced).toHaveCount(0)
  await expect(totals.locator('.bxs-stat-benchmark')).toHaveCount(0)

  await leaders.getByRole('button', { name: /Lines of the night.*Contains spoilers/ }).click()
  const linesTab = leaders.getByRole('tab', { name: 'Lines of the night' })
  const leadersPanel = leaders.getByRole('tabpanel', { name: 'Lines of the night' })
  const leaderLine = leadersPanel.getByRole('group', { name: `${MY_PLAYER.name} line` })
  await expect(leadersPanel.getByRole('listitem')).toHaveCount(3)
  await expect(leaders.getByRole('button', { name: /^(All stats|8 categories)$/ })).toHaveCount(0)
  const leaderLabels = mobile ? CATEGORY_LABELS : ['MIN', ...CATEGORY_LABELS]
  await expect(leaderLine.locator('dt:visible')).toHaveText(leaderLabels)
  await expectStatRows(leaderLine, mobile ? [4, 4] : [9])
  const sharedStats = line.locator('dl > div').filter({ hasNot: page.getByText(mobile ? /^(MIN|USG%)$/ : /^USG%$/) }).locator('dt, dd')
  await expect(leaderLine.locator('dt:visible, dd:visible')).toHaveText(await sharedStats.allTextContents())
  expect(await background(tile(leaderLine, 'PTS'))).toBe(pointsHeat)
  const leaderMinutes = leadersPanel.getByRole('listitem')
    .filter({ has: page.getByRole('group', { name: `${MY_PLAYER.name} line` }) })
    .getByText(`${MY_PLAYER.min} min`, { exact: true })
  if (mobile) await expect(leaderMinutes).toBeVisible()
  else await expect(leaderMinutes).toBeHidden()

  await linesTab.press('ArrowRight')
  const free = leaders.getByRole('tabpanel', { name: 'FA of the night' })
  await expect(free.getByRole('link', { name: FREE_AGENT.name })).toBeVisible()
  await expect(free.getByRole('listitem')).toHaveCount(1)
  await expect(free.getByText('Z-score', { exact: true })).toBeVisible()
  const faLine = free.getByRole('group', { name: `${FREE_AGENT.name} line` })
  await expect(faLine.locator('dt:visible')).toHaveText(leaderLabels)
  await expect(tile(faLine, 'PTS')).toHaveAttribute('data-z-heat', 'above')
  await expectStatRows(faLine, mobile ? [4, 4] : [9])
  const faMinutes = free.getByText(`${FREE_AGENT.min} min`, { exact: true })
  if (mobile) await expect(faMinutes).toBeVisible()
  else await expect(faMinutes).toBeHidden()
  await expectNoHorizontalScroll(page)

  await my.getByRole('button', { name: /MEM 124 @ CLE 121/ }).click()
  await expect(page).toHaveURL(new RegExp(`game=${BOX.game_id}`))
})

test('my player lines show all eight categories before live slate totals have arrived', async ({ page }) => {
  const live = { ...BOX, status: 'live', status_detail: 'Q3 4:18' }
  await page.clock.setFixedTime(new Date('2026-11-19T02:00:00Z'))
  await mockApi(page, {
    ...BASE,
    '/nba/scoreboard': { date: DATE, games: [live] },
    '/nba/scoreboard/values': { ...BASE['/nba/scoreboard/values'], complete: false, categories: ['PTS', 'TO'], players: [] },
    [`/nba/games/${BOX.game_id}/boxscore`]: live,
  })
  await page.goto(`/box-scores?date=${DATE}&ff=mobile`)
  const mine = page.getByRole('region', { name: 'My players' })
  await mine.getByRole('button', { name: /My players/ }).click()
  const line = mine.getByRole('group', { name: `${MY_PLAYER.name} line` })
  await expect(line.locator('dt')).toHaveText(['MIN', 'USG%', ...CATEGORY_LABELS])
  await expect(line.getByText('PTS', { exact: true }).locator('..').locator('dd')).toHaveText(MY_PLAYER.pts)
  await expect(line.locator('[data-z-heat]')).toHaveCount(0)
  await expect(mine.getByRole('group', { name: 'Slate summary view' })).toHaveCount(0)
})

test('pregame rosters show ownership and injuries, with a compact team picker', async ({ page }) => {
  const upcoming = { ...BOX, game_id: 'pregame', status: 'scheduled', status_detail: '', periods: [], plays: [], away: scheduledSide(BOX.away), home: scheduledSide(BOX.home) }
  await mockApi(page, {
    ...BASE,
    '/nba/scoreboard': { date: DATE, games: [upcoming] },
    '/nba/scoreboard/values': { ...BASE['/nba/scoreboard/values'], complete: false, players: [] },
    '/nba/games/pregame/boxscore': upcoming,
    '/nba-teams/29/depthchart': depthChart(BOX.away, [athlete(MY_PLAYER, 'Questionable'), athlete(BENCH_PLAYER, 'Out')]),
    '/nba-teams/5/depthchart': depthChart(BOX.home, [athlete(FREE_AGENT)]),
  })
  await page.goto(`/box-scores?date=${DATE}&game=pregame&ff=mobile`)
  const rosters = page.getByRole('region', { name: 'Pregame rosters' })
  await expect(rosters.getByText('Starts in')).toBeVisible()
  const mine = rosters.getByRole('link', { name: MY_PLAYER.name })
  await expect(mine).toBeVisible()
  await expect(mine.locator('xpath=ancestor::li').getByText('My team')).toBeVisible()
  await expect(rosters.getByText('Questionable')).toBeVisible()
  await expect(rosters.getByRole('link', { name: BENCH_PLAYER.name })).toHaveCount(0)

  const teamPicker = rosters.getByRole('group', { name: 'Pregame NBA team' })
  if (isMobile(page)) {
    await expect(rosters.getByRole('link', { name: FREE_AGENT.name })).toHaveCount(0)
    await teamPicker.getByRole('button', { name: BOX.home.name }).click()
    await expect(mine).toHaveCount(0)
  } else {
    await expect(teamPicker).toHaveCount(0)
  }
  const freeAgent = rosters.getByRole('link', { name: FREE_AGENT.name })
  await expect(freeAgent).toBeVisible()
  const rosteredOnly = rosters.getByRole('switch', { name: 'Rostered players only' })
  await expect(rosteredOnly).not.toBeChecked()
  await rosteredOnly.click()
  await expect(freeAgent).toHaveCount(0)
  await expect(rosters.getByText('No rostered players.')).toBeVisible()
  if (isMobile(page)) {
    await teamPicker.getByRole('button', { name: BOX.away.name }).click()
    await expect(mine).toBeVisible()
    await expect(rosteredOnly).toBeChecked()
    await teamPicker.getByRole('button', { name: BOX.home.name }).click()
  }
  await expect(rosteredOnly).toBeChecked()
  await rosteredOnly.press('Space')
  await expect(rosteredOnly).not.toBeChecked()
  await expect(freeAgent).toBeVisible()
  await expectNoHorizontalScroll(page)
})
