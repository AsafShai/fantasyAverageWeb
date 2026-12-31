import type { Page } from '@playwright/test'
import { test, expect, isMobile, expectNoHorizontalScroll } from './support/test'
import { API_BASE_URL, fixture } from './support/mockApi'

// The Team page and the menu in every width of a desktop window. With the scrollbar on, as on a
// computer: it takes 15px of the page that the width in a media query still counts.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })
test.beforeEach(({ page }) => test.skip(isMobile(page), 'desktop only'))

test('the narrowest desktop window: menu and players fit in every view', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fw:myTeam.id', '1'))
  await page.setViewportSize({ width: 768, height: 900 })
  for (const query of ['', '?day=2026-11-02', '?day=2026-10-21', '?mode=stats&period=last_15']) {
    await page.goto(`/team/1${query}`)
    await expect(page.getByTestId('team-row').first()).toBeVisible()
    const cut = await page.evaluate(() => [...document.querySelectorAll('nav[aria-label="Main"] *, .mr-tm-desk-box')]
      .filter(el => getComputedStyle(el).overflowX === 'auto' && el.scrollWidth > el.clientWidth + 1).map(el => el.className))
    expect(cut, query).toEqual([])
    await expectNoHorizontalScroll(page)
  }
})

test('a long last name is never broken inside a word', async ({ page }) => {
  const names = ['Victor Wembanyama', 'Giannis Antetokounmpo', 'Nickeil Alexander-Walker', 'Isaiah Hartenstein']
  const team = fixture<{ players: object[] }>('team-detail')
  const night = fixture<{ players: { stats: object | null }[] }>('team-roster-day')
  const named = (player: object) => names.map((player_name, i) => ({ ...player, player_name, player_id: i + 1 }))
  await page.route(url => url.pathname.endsWith('/teams/1'), route => route.fulfill({ json: { ...team, players: named(team.players[0]) } }))
  await page.route(url => url.pathname.endsWith('/teams/1/roster-day'), route => route.fulfill({ json: { ...night, players: named(night.players.find(p => p.stats)!) } }))
  for (const [query, days] of [['', ''], ['?mode=stats', ''], ['?day=2026-10-21', 'Next 7'], ['?day=2026-10-21', 'Next 14']]) {
    await page.goto(`/team/1${query}`)
    if (days) await page.getByRole('radio', { name: days }).click()
    await expect(page.locator('.mr-tm-desk .mr-tm-pname')).toHaveCount(names.length)
    for (const width of [768, 967, 968, 1130, 1279, 1280, 1366, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      const broken = await page.locator('.mr-tm-desk .mr-tm-pname').evaluateAll(all => all.flatMap((name) => {
        const text = name.lastChild!
        return [...text.textContent!.matchAll(/[^\s-]+-?/g)].filter((word) => {
          const range = document.createRange()
          range.setStart(text, word.index)
          range.setEnd(text, word.index + word[0].length)
          return new Set([...range.getClientRects()].map(line => Math.round(line.top))).size > 1
        }).map(word => word[0])
      }))
      expect(broken, `${width}px ${query} ${days}`).toEqual([])
    }
  }
})

for (const days of [7, 14]) test(`${days} days after a night to come fit in every width`, async ({ page }) => {
  const team = fixture<{ players: { stats: Record<string, number> }[] } & Record<string, unknown>>('team-detail')
  // Ranks of three digits, side by side.
  const player = { ...team.players[0], player_id: 150, player_name: "De'Anthony Alexander-Walker" }
  const league = Array.from({ length: 150 }, (_, i) => ({ ...player, player_id: i + 1, player_name: `Player ${i}`, stats: { ...player.stats, pts: 1000 - i } }))
  await page.route(url => url.pathname.endsWith('/teams/1'), route => route.fulfill({ json: { ...team, players: [player] } }))
  await page.route(url => /\/players\/?$/.test(url.pathname), route => route.fulfill({ json: { players: league, total_count: 150, page: 1, limit: 1200, has_more: false } }))
  await page.goto('/team/1?day=2026-10-21')
  await page.getByRole('radio', { name: `Next ${days}` }).click()
  await expect(page.locator('.mr-tm-desk-table thead th')).toHaveCount(6 + days)
  await expect(page.locator('.mr-tm-rank-cell').first()).toHaveText('#150')
  for (const width of [768, 967, 968, 1130, 1279, 1280, 1366, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    await expect.poll(() => crowded(page), { message: `${width}px` }).toEqual([])
    // Nothing in a cell reaches past it.
    const cut = await page.locator('.mr-tm-desk-table :is(.mr-tm-games, .mr-tm-tonight-cell, .mr-tm-rank-cell)').evaluateAll(all => all.filter((cell) => {
      const range = document.createRange()
      range.selectNodeContents(cell)
      return range.getBoundingClientRect().right > cell.getBoundingClientRect().right + 0.5
    }).map(cell => cell.textContent))
    expect(cut, `${width}px`).toEqual([])
    // The two ranks stand apart, and his positions are written out.
    const [last15, season] = await page.locator('.mr-tm-desk-table tbody .mr-tm-rank-cell').evaluateAll(all => all.slice(0, 2).map((cell) => {
      const range = document.createRange()
      range.selectNodeContents(cell)
      return range.getBoundingClientRect()
    }))
    expect(season.left - last15.right, `${width}px`).toBeGreaterThanOrEqual(5)
    expect(await page.locator('.mr-tm-who-sub').first().evaluate(el => getComputedStyle(el).textOverflow !== 'ellipsis' && el.scrollWidth <= el.clientWidth + 1), `${width}px`).toBe(true)
  }
})

test('no option button is left alone on a second line', async ({ page }) => {
  for (const width of [768, 1130, 1280, 1366, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    for (const query of ['', '?mode=stats&period=season', '?mode=stats&period=season&sort=pts&order=desc']) {
      await page.goto(`/team/1${query}`)
      await expect(page.getByTestId('team-row').first()).toBeVisible()
      const views = (await page.getByRole('radiogroup', { name: 'What the table shows' }).boundingBox())!
      const middles = await page.locator('.mr-tm-tools-end > *').evaluateAll(all => all.map(el => { const box = el.getBoundingClientRect(); return Math.round((box.top + box.bottom) / 2) }))
      expect(Math.max(...middles) - Math.min(...middles), `${width}px ${query}`).toBeLessThanOrEqual(2)
      // With room to spare they share the line with the views, sorted or not.
      if (width < 1130) continue
      expect(Math.abs(middles[0] - (views.y + views.height / 2)), `${width}px ${query}`).toBeLessThanOrEqual(2)
      // Not just barely: another computer can draw the letters a little wider.
      const options = (await page.locator('.mr-tm-tools-end').boundingBox())!
      expect(options.x - (views.x + views.width), `${width}px ${query}`).toBeGreaterThan(30)
    }
  }
})

for (const team of ['1', null]) {
  test(`the menu fits at every width, ${team ? 'with' : 'without'} a team chosen`, async ({ page }) => {
    if (team) await page.addInitScript(id => localStorage.setItem('fw:myTeam.id', id), team)
    await page.goto('/team/1')
    const menu = page.getByRole('navigation', { name: 'Main' })
    await expect(menu.getByRole('combobox', { name: 'My team' })).toBeVisible()
    for (const width of [768, 800, 860, 939, 940, 955, 1024, 1080, 1130, 1179, 1180, 1279, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      // The search box takes a moment to follow the window.
      await expect.poll(() => menu.evaluate(nav => [...nav.querySelectorAll('*')]
        .filter(el => getComputedStyle(el).overflowX === 'auto' && el.scrollWidth > el.clientWidth).map(el => `${el.clientWidth} of ${el.scrollWidth}`)), { message: `${width}px` }).toEqual([])
    }
  })
}


/** Texts of neighbouring headings with less than 3px between them, and any sideways scroll of the table. */
const crowded = (page: Page) => page.locator('.mr-tm-desk-table').evaluate((table) => {
  const texts = [...table.querySelectorAll('thead th')].map(head => [...head.querySelectorAll('.mr-tm-th-k, .mr-tm-tot > span, .mr-tm-tot:not(:has(span))')].map((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    return { text: el.textContent, box: range.getBoundingClientRect() }
  }).filter(bit => bit.box.width > 0))
  const close = texts.flatMap((bits, i) => bits.flatMap(a => (texts[i + 1] ?? [])
    .filter(b => a.box.top < b.box.bottom - 2 && b.box.top < a.box.bottom - 2 && b.box.left - a.box.right < 3)
    .map(b => `${a.text} and ${b.text}: ${(b.box.left - a.box.right).toFixed(1)}px`)))
  const over = table.parentElement!.scrollWidth - table.parentElement!.clientWidth
  return over > 0 ? [...close, `${over}px of sideways scroll`] : close
})

/** A team's totals as ten players' own numbers. */
const share = (totals: Record<string, number>) => Array.from({ length: 10 }, (_, i) =>
  Object.fromEntries(Object.entries(totals).map(([key, total]) => [key, Math.floor(total / 10) + (i < total % 10 ? 1 : 0)])))

for (const [view, query, total] of [
  ['a season', '?mode=stats&period=season&sort=pts&order=desc', '12087'],
  ['a night', '', '61/131'],
]) {
  test(`the totals of ${view} do not run into each other`, async ({ page }) => {
    // As much as a full roster adds up to: by the end of December, and in a busy night.
    const team = fixture<{ players: { stats: Record<string, number> }[] } & Record<string, unknown>>('team-detail')
    const season = { gp: 414, minutes: 12087, fgm: 2447, fga: 5276, ftm: 1503, fta: 1874, three_pm: 785, reb: 2219, ast: 1607, stl: 430, blk: 250, pts: 7182 }
    await page.route(`${API_BASE_URL}/teams/1*`, route => route.fulfill({ json: { ...team, players: share(season).map((stats, i) => ({ ...team.players[0], player_name: `Player ${i}`, stats: { ...team.players[0].stats, ...stats } })) } }))
    const night = fixture<{ players: { lineup_slot: string; stats: object | null }[] } & Record<string, unknown>>('team-roster-day')
    const starter = night.players.find(p => p.stats && !['BE', 'IR'].includes(p.lineup_slot))!
    const line = { minutes: 292, fgm: 61, fga: 131, ftm: 34, fta: 50, three_pm: 20, reb: 53, ast: 45, stl: 19, blk: 12, pts: 176 }
    await page.route(`${API_BASE_URL}/teams/1/roster-day*`, route => route.fulfill({ json: { ...night, players: share(line).map((stats, i) => ({ ...starter, player_id: i + 1, player_name: `Player ${i}`, stats })) } }))
    await page.addInitScript(() => localStorage.setItem('fw:teamDetail.showAverages', 'false'))
    await page.goto(`/team/1${query}`)
    await expect(page.locator('.mr-tm-desk-table thead').getByText(total)).toBeVisible()
    for (const width of [768, 860, 967, 968, 1024, 1130, 1279, 1280, 1366, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      await expect.poll(() => crowded(page), { message: `${width}px` }).toEqual([])
    }
  })
}
