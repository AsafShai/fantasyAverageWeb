import { readFileSync } from 'node:fs'
import type { BoxPlayerLine, BoxTeamBox, GameBoxScore, SlateLine } from '../src/types/boxScore'
import { gameAsPlayer } from '../src/components/boxScores/slateValues'
import { mockApi } from './support/mockApi'
import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'

const DATE = '2026-11-18'
const BOX = JSON.parse(readFileSync(new URL('../src/components/boxScores/__tests__/fixtures/boxscore-401910007.json', import.meta.url), 'utf8')) as GameBoxScore
const MY_PLAYER = BOX.away.bench.find(player => player.name === 'Olivier-Maxence Prosper')!
const BENCH_PLAYER = BOX.away.starters.find(player => player.name === 'Cam Spencer')!
const FREE_AGENT = BOX.home.starters.find(player => player.name === 'Donovan Mitchell')!

function slateLine(player: BoxPlayerLine, team: BoxTeamBox, opponent: BoxTeamBox, owned: boolean, started: boolean): SlateLine {
  const [FGM, FGA] = player.fg.split('-').map(Number)
  const [FTM, FTA] = player.ft.split('-').map(Number)
  const [threeMade] = player.fg3.split('-').map(Number)
  return {
    ...player,
    team_abbr: team.abbreviation, team_logo: team.logo, opponent_abbr: opponent.abbreviation, is_home: team === BOX.home,
    game_id: BOX.game_id, game_status: 'live',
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
    date: DATE, complete: false, games_counted: 1, categories: ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'], reverse_categories: [],
    players: SLATE_LINES, fantasy_players: Object.fromEntries(SLATE_LINES.map(line => [line.player_id, line])),
  },
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fw:myTeam.id', '1'))
  if (isMobile(page)) {
    await page.setViewportSize({ width: 320, height: 740 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
  }
})

test('live plays feed opens from My players on a live slate', async ({ page }) => {
  const live = { ...BOX, status: 'live' as const, status_detail: 'Q3 4:18' }
  await page.clock.setFixedTime(new Date('2026-11-19T02:00:00Z'))
  await mockApi(page, {
    ...BASE,
    '/nba/scoreboard': { date: DATE, games: [live] },
    [`/nba/games/${BOX.game_id}/boxscore`]: live,
  })
  await page.goto(`/box-scores?date=${DATE}&ff=mobile`)
  const mine = page.getByRole('region', { name: 'My players' })
  await expect(mine.getByRole('button', { name: /My players/ })).toHaveAttribute('aria-expanded', 'false')
  await expect(mine.getByRole('button', { name: 'Live plays' })).toBeVisible()
  await expect(mine.getByText('Olivier-Maxence Prosper makes reverse layup')).toHaveCount(0)
  await mine.getByRole('button', { name: 'Live plays' }).click()
  const feed = isMobile(page)
    ? page.getByRole('dialog', { name: 'Live plays' })
    : mine.getByRole('region', { name: 'Live plays' })
  await expect(feed).toBeVisible()
  if (!isMobile(page)) {
    await expect(mine.getByRole('button', { name: /My players/ })).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('dialog', { name: 'Live plays' })).toHaveCount(0)
    await expect(mine.getByRole('heading', { name: 'Playing', exact: true })).toBeVisible()
  }
  await expect(feed.getByText(/Olivier-Maxence Prosper/).first()).toBeVisible()
  await expect(feed.getByRole('button', { name: 'MEM @ CLE' }).first()).toBeVisible()
  await expect(feed.getByRole('button', { name: 'Make' })).toHaveCount(0)
  await expect(feed.getByRole('button', { name: 'Filters' })).toHaveCount(0)
  await feed.getByRole('button', { name: 'Event type: All types' }).click()
  const types = page.getByRole('group', { name: 'Event type', exact: true })
  await expect(types).toBeVisible()
  await expect(types.getByRole('checkbox', { name: 'Make' })).toBeChecked()
  await expect(types.getByRole('checkbox', { name: 'Sub' })).toBeChecked()
  await types.getByRole('checkbox', { name: 'Sub' }).click()
  await expect(types.getByRole('checkbox', { name: 'Sub' })).not.toBeChecked()
  await feed.getByRole('button', { name: /Event type:/ }).click()
  await expect(types).toHaveCount(0)
  await expect(feed.getByText(/Olivier-Maxence Prosper makes reverse layup/)).toBeVisible()
  await expect(feed.getByText(/Olivier-Maxence Prosper enters the game/)).toHaveCount(0)
  await feed.getByRole('button', { name: 'Game: All games' }).click()
  const games = page.getByRole('group', { name: 'Game', exact: true })
  await expect(games).toBeVisible()
  await expect(games.getByRole('checkbox', { name: 'MEM @ CLE' })).toBeChecked()
  await expect(games.getByRole('button', { name: 'MEM @ CLE, 2 players' })).toBeVisible()
  await expect(games.getByRole('checkbox', { name: 'Cam Spencer' })).toHaveCount(0)
  await games.getByRole('button', { name: 'MEM @ CLE, 2 players' }).click()
  await expect(games.getByRole('checkbox', { name: 'Olivier-Maxence Prosper' })).toBeChecked()
  await expect(games.getByRole('checkbox', { name: 'Cam Spencer' })).toBeChecked()
  await games.getByRole('checkbox', { name: 'Cam Spencer' }).click()
  await expect(games.getByRole('checkbox', { name: 'Cam Spencer' })).not.toBeChecked()
  await feed.getByRole('button', { name: /Game:/ }).click()
  await expect(games).toHaveCount(0)
  await expect(feed.getByText(/Olivier-Maxence Prosper makes reverse layup/)).toBeVisible()
  await expect(feed.getByText(/Cam Spencer makes 24-foot three pointer/)).toHaveCount(0)
  await expectNoHorizontalScroll(page)
  if (isMobile(page)) {
    await page.goBack()
    await expect(feed).toHaveCount(0)
  } else {
    await mine.getByRole('button', { name: /My players/ }).click()
    await expect(feed).toHaveCount(0)
  }
})

test('plays feed stays available on a finished past day', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-19T02:00:00Z'))
  await mockApi(page, {
    ...BASE,
    '/nba/scoreboard': { date: DATE, games: [BOX] },
    '/nba/scoreboard/values': { ...BASE['/nba/scoreboard/values'], complete: true, players: SLATE_LINES.map(line => ({ ...line, game_status: 'final' })) },
    [`/nba/games/${BOX.game_id}/boxscore`]: BOX,
  })
  await page.goto(`/box-scores?date=${DATE}&ff=mobile`)
  const mine = page.getByRole('region', { name: 'My players' })
  await expect(mine.getByRole('button', { name: /My players/ })).toHaveAttribute('aria-expanded', 'false')
  await expect(mine.getByRole('button', { name: 'Live plays' })).toHaveCount(0)
  await expect(mine.getByRole('button', { name: 'Plays' })).toBeVisible()
  await mine.getByRole('button', { name: 'Plays' }).click()
  const feed = isMobile(page)
    ? page.getByRole('dialog', { name: 'Plays' })
    : mine.getByRole('region', { name: 'Plays' })
  await expect(feed).toBeVisible()
  if (!isMobile(page)) {
    await expect(mine.getByRole('button', { name: /My players/ })).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('dialog', { name: 'Plays' })).toHaveCount(0)
  }
  await expect(feed.getByText(/Olivier-Maxence Prosper/).first()).toBeVisible()
  await expectNoHorizontalScroll(page)
  if (isMobile(page)) {
    await page.goBack()
    await expect(feed).toHaveCount(0)
  } else {
    await mine.getByRole('button', { name: /My players/ }).click()
    await expect(feed).toHaveCount(0)
  }
})
