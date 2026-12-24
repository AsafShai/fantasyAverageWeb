import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * New pages are built from src/ui, without a stylesheet or a table of their own.
 * These are the ones from before that rule. The lists only get shorter: a new
 * name here means the kit is missing something, so add it there first.
 */
const OWN_STYLES = [
  'components/MatchupDisplay.css',
  'components/activity/activityLedger.css',
  'components/activity/pickups.css',
  'components/activity/transactions.css',
  'components/boxScores/boxScoreSections.css',
  'components/boxScores/scoreboardGameTile.css',
  'components/draft/draftReport.css',
  'components/draft/faReport.css',
  'components/fantasyNight/nightComparison.css',
  'components/fantasyNight/nightMap.css',
  'components/hints/hints.css',
  'components/injuries/injuryVisuals.css',
  'components/nba/depthChartExclude.css',
  'components/rosterLab/rosterLab.css',
  'components/share/DailyRecapShareCard.css',
  'components/share/FantasyNightShareCard.css',
  'components/share/NightMapShareCard.css',
  'components/share/PlayerDossierShareCard.css',
  'components/share/ShareCard.css',
  'components/share/ShootingShareCard.css',
  'components/share/TeamDossierShareCard.css',
  'components/share/WithWithoutShareCard.css',
  'components/shootingMap/shootingMap.css',
  'components/teamB2bRest.css',
  'components/today/benchedStars.css',
  'index.css',
  'mobile/activity/activity.css',
  'mobile/bob/bob.css',
  'mobile/minigames/minigames.css',
  'mobile/mobile.css',
  'mobile/nba/nba.css',
  'mobile/pages/analytics/analytics.css',
  'mobile/pages/fantasyNight/fantasyNight.css',
  'mobile/pages/playerRankings/playerRankings.css',
  'mobile/pages/players/players.css',
  'mobile/pages/rankings/rankings.css',
  'mobile/profile/profile.css',
  'mobile/projections/projections.css',
  'mobile/settings/settings.css',
  'mobile/team/team.css',
  'mobile/today/today.css',
  'mobile/tokens.css',
  'mobile/trends/trends.css',
  'pages/Players.css',
  'pages/Trade/mobile/trade-mobile.css',
  'pages/Trade/trade-comparison.css',
  'pages/TradeMerge/tradeMerge.css',
  'pages/withWithout/withWithout.css',
]

/** Raw <table>: share cards (drawn as pictures), and grids with their own cell layout. */
const OWN_TABLES = [
  'components/PlayerGameLog.tsx',
  'components/PlayerNextGameCard.tsx',
  'components/RosterDayView.tsx',
  'components/SlotUsageTable.tsx',
  'components/TeamNightGrid.tsx',
  'components/TeamScheduleView.tsx',
  'components/activity/Pickups.tsx',
  'components/boomOrBust/SurpriseTable.tsx',
  'components/boxScores/BoxScorePanel.tsx',
  'components/draft/DraftReportBoard.tsx',
  'components/draft/DraftReportPicks.tsx',
  'components/draft/DraftTeamValue.tsx',
  'components/draft/FaReportView.tsx',
  'components/fantasyNight/NightMapPins.tsx',
  'components/leagueHistory/StintStats.tsx',
  'components/minigames/LeaderboardCard.tsx',
  'components/playerRankings/RankingsTable.tsx',
  'components/rosterLab/TradeImpact.tsx',
  'components/share/EstimatorShareCards.tsx',
  'components/share/RankingsShareCard.tsx',
  'components/share/WithWithoutShareCard.tsx',
  'components/today/RankMovers.tsx',
  'components/today/RosterHealth.tsx',
  'mobile/minigames/MobileLeaderboard.tsx',
  'mobile/nba/MobileNbaTeams.tsx',
  'mobile/nba/MobileSchedule.tsx',
  'mobile/profile/NextGameCard.tsx',
  'mobile/team/MobileRoster.tsx',
  'pages/Analytics.tsx',
  'pages/Players.tsx',
  'pages/Schedule.tsx',
  'pages/TeamDetail.tsx',
  'pages/Trade/components/TeamRankingsBar.tsx',
  'pages/TradeMerge/AnalysisTabs.tsx',
  'pages/Trends.tsx',
  'pages/draft/MockDraftRoom.tsx',
  'pages/draft/MockProjectedStandings.tsx',
  'pages/minigames/WhoAmIGame.tsx',
  'pages/withWithout/WithWithoutGames.tsx',
  'pages/withWithout/WithWithoutResults.tsx',
]

const SRC = join(__dirname, '..', '..')
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .map(f => f.replaceAll('\\', '/'))
  .filter(f => !f.startsWith('ui/') && !f.includes('__tests__'))
  .sort()

describe('new code uses the kit', () => {
  it('adds no stylesheet: use the components and Tailwind classes', () => {
    expect(files.filter(f => f.endsWith('.css'))).toEqual(OWN_STYLES)
  })

  it('draws tables with Table (desktop) or DataTable (phone)', () => {
    expect(files.filter(f => f.endsWith('.tsx') && /<table\b/.test(readFileSync(join(SRC, f), 'utf8')))).toEqual(OWN_TABLES)
  })
})
