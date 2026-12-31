import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * New pages are built from src/ui, without a stylesheet or a table of their own.
 * These are the ones from before that rule. The lists only get shorter: a new
 * name here means the kit is missing something, so add it there first.
 */

/** Stylesheets, and what each does that the components and Tailwind classes do not. */
const OWN_STYLES: Record<string, string> = {
  'components/MatchupDisplay.css': 'one matchup cell and panel in many tables: sizes itself to its container',
  'components/activity/activityLedger.css': 'day groups that lay out by the width of their container',
  'components/activity/pickups.css': 'the Undrafted Report look (faReport.css) for Pickups, by container width',
  'components/activity/transactions.css': 'move badges and trade packages: one colour pair per kind of move',
  'components/boxScores/boxScoreSections.css': "container layouts, heat mixed from the player's z, forced colours",
  'components/boxScores/scoreboardGameTile.css': 'game rail: snap scrolling and tiles sized from the rail',
  'components/draft/draftReport.css': 'report drawn like a page: pinned board, resizable columns, container layouts',
  'components/draft/faReport.css': 'report drawn like a page: table or cards by container width',
  'components/fantasyNight/nightMap.css': 'player map: chart, tooltip and touch areas drawn by hand',
  'components/hints/hints.css': 'hint sheet with its own animation and phone and desktop layouts',
  'components/injuries/injuryVisuals.css': 'the flash of a changed injury (@starting-style)',
  'components/rosterLab/rosterLab.css': 'drag and drop board, container layouts',
  'components/share/DailyRecapShareCard.css': 'a share card, drawn as a picture at a fixed size',
  'components/share/FantasyNightShareCard.css': 'a share card, drawn as a picture at a fixed size',
  'components/share/NightMapShareCard.css': 'a share card, drawn as a picture at a fixed size',
  'components/share/PlayerDossierShareCard.css': 'a share card, drawn as a picture at a fixed size',
  'components/share/ShareCard.css': 'a share card, drawn as a picture at a fixed size',
  'components/share/ShootingShareCard.css': 'a share card, drawn as a picture at a fixed size',
  'components/share/TeamDossierShareCard.css': 'a share card, drawn as a picture at a fixed size',
  'components/share/TradeReportShareCard.css': 'a share card, drawn as a picture at a fixed size',
  'components/share/WithWithoutShareCard.css': 'a share card, drawn as a picture at a fixed size',
  'components/shootingMap/shootingMap.css': 'colours and cursor the chart engine reads',
  'components/teamB2bRest.css': 'back-to-back squares, tips and lines drawn by hand',
  'index.css': 'the entry file: Tailwind, the theme, page-wide rules',
  'mobile/minigames/minigames.css': 'game boards, keyboard and map sheet',
  'mobile/mobile.css': 'the phone kit itself',
  'mobile/nba/nba.css': 'schedule bars, night grid and depth chart drawn by hand',
  'mobile/pages/analytics/analytics.css': "heat cells and the frame around the picked team's row",
  'mobile/pages/playerRankings/playerRankings.css': 'the filter panel and ranking table four pages share',
  'mobile/pages/rankings/rankings.css': 'standings table with places for the change beside each number',
  'mobile/profile/profile.css': 'z bars, minutes and value cards of the profile',
  'mobile/team/team.css': "team page grid and the roster table's row states, desktop and phone",
  'mobile/today/today.css': 'the dark standings card, deadline banner and lists',
  'mobile/tokens.css': 'the phone theme',
  'pages/Players.css': 'header, pinned name and hover have to reach the matchup row another component draws',
  'pages/Trade/mobile/trade-mobile.css': 'restyles the desktop comparison for a phone',
  'pages/Trade/trade-comparison.css': 'versus board, z slider and the trade picture',
  'pages/TradeMerge/tradeMerge.css': 'deal board with lanes: container layouts, desktop and phone',
  'pages/withWithout/withWithout.css': 'table or cards by container width',
}

/** Raw <table>, and why. Share cards are drawn as pictures: fixed sizes, nothing to scroll, their own stylesheet. */
const OWN_TABLES = [
  'components/share/EstimatorShareCards.tsx',
  'components/share/RankingsShareCard.tsx',
  'components/share/WithWithoutShareCard.tsx',
]

const SRC = join(__dirname, '..', '..')
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .map(f => f.replaceAll('\\', '/'))
  .filter(f => !f.startsWith('ui/') && !f.includes('__tests__'))
  .sort()

describe('new code uses the kit', () => {
  it('adds no stylesheet: use the components and Tailwind classes', () => {
    expect(files.filter(f => f.endsWith('.css'))).toEqual(Object.keys(OWN_STYLES).sort())
  })

  it('draws tables with Table (desktop) or DataTable / PhoneTable (phone)', () => {
    expect(files.filter(f => f.endsWith('.tsx') && /<table\b/.test(readFileSync(join(SRC, f), 'utf8')))).toEqual(OWN_TABLES)
  })
})
