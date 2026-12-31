import { lazy } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router'
import Layout from './components/Layout'
import GlobalLoadingBar from './components/GlobalLoadingBar'
import ErrorBoundary from './components/ErrorBoundary'
import { FF_FEATURE_STORE, FF_DRAFT_REPORT, FF_DRAFT_PAGES, FF_BOOM_OR_BUST, FF_ROSTER_LAB } from './config/featureFlags'
import { FF_LEAGUE_ACTIVITY, FF_WITH_WITHOUT, FF_TRADE_MERGE } from './config/featureFlags'
import { MyTeamProvider } from './context/MyTeamContext'
import { openingRedirect } from './utils/startPage'

const Today = lazy(() => import('./pages/Today'))
const Rankings = lazy(() => import('./pages/Rankings'))
const Teams = lazy(() => import('./pages/Teams'))
const TeamDetail = lazy(() => import('./pages/TeamDetail'))
const Analytics = lazy(() => import('./pages/Analytics'))
const Estimator = lazy(() => import('./pages/Estimator'))
const Trade = lazy(() => import('./pages/Trade').then(m => ({ default: m.Trade })))
const TradeMerge = lazy(() => import('./pages/TradeMerge/TradeMergePage'))
const Players = lazy(() => import('./pages/Players'))
const WithWithout = lazy(() => import('./pages/WithWithout'))
const Injuries = lazy(() => import('./pages/Injuries'))
const NbaTeams = lazy(() => import('./pages/NbaTeams'))
const BoxScores = lazy(() => import('./pages/BoxScores'))
const FantasyNight = lazy(() => import('./pages/FantasyNight'))
const Schedule = lazy(() => import('./pages/Schedule'))
const FeatureStore = lazy(() => import('./pages/FeatureStore'))
const NotFound = lazy(() => import('./pages/NotFound'))
const PlayerRankings = lazy(() => import('./pages/PlayerRankings'))
const Projections = lazy(() => import('./pages/Projections'))
const BoomOrBust = lazy(() => import('./pages/BoomOrBust'))
const TradeEffect = lazy(() => import('./pages/TradeEffect'))
const DraftReport = lazy(() => import('./pages/DraftReport'))
const FaReport = lazy(() => import('./pages/FaReport'))
const Trends = lazy(() => import('./pages/Trends'))
const ShootingMap = lazy(() => import('./pages/ShootingMap'))
const Minigames = lazy(() => import('./pages/Minigames'))
const HangmanGame = lazy(() => import('./pages/minigames/HangmanGame'))
const WhoHePlayForGame = lazy(() => import('./pages/minigames/WhoHePlayForGame'))
const WhoAmIGame = lazy(() => import('./pages/minigames/WhoAmIGame'))
const NowYouSeeMeGame = lazy(() => import('./pages/minigames/NowYouSeeMeGame'))
const PlayerProfile = lazy(() => import('./pages/PlayerProfile'))
const AdpPage = lazy(() => import('./pages/draft/AdpPage'))
const DraftBoardPage = lazy(() => import('./pages/draft/DraftBoardPage'))
const PreDraftRankingsPage = lazy(() => import('./pages/draft/PreDraftRankingsPage'))
const MockDraftPage = lazy(() => import('./pages/draft/MockDraftPage'))
const MoversPage = lazy(() => import('./pages/draft/MoversPage'))
const LeagueActivity = lazy(() => import('./pages/LeagueActivity'))
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.SettingsRoute })))

/** The Scatter Map's old address: links to it keep working, team filters included. */
function ShootingMapRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/scatter-map${search}`} replace />
}

function App() {
  const { pathname, search } = useLocation()
  const opening = openingRedirect(pathname, search)
  return (
    <div className="min-h-screen bg-sunken">
      <GlobalLoadingBar />
      <ErrorBoundary>
        <MyTeamProvider>
          {pathname === '/' && opening ? <Navigate to={opening} replace /> : (
            <Routes>
              <Route path="/" element={<Layout />}>
                <Route index element={<Today />} />
                <Route path="rankings" element={<Rankings />} />
                {/* The heatmap is a view of the standings. Going through here also opens it from the standings page itself. */}
                <Route path="heatmap" element={<Navigate to="/rankings?view=standings&heat=1" replace />} />
                <Route path="shots" element={<Navigate to="/analytics" replace />} />
                <Route path="teams" element={<Teams />} />
                <Route path="team/:teamId" element={<TeamDetail />} />
                <Route path="analytics" element={<Analytics />} />
                <Route path="estimator" element={<Estimator />} />
                <Route path="trade" element={FF_TRADE_MERGE ? <TradeMerge /> : <Trade />} />
                {/* The merged Trade Analyzer has Roster impact built in: the old page's address goes there. */}
                {FF_TRADE_MERGE
                  ? <Route path="trade-effect" element={<Navigate to="/trade" replace />} />
                  : FF_ROSTER_LAB && <Route path="trade-effect" element={<TradeEffect />} />}
                <Route path="players" element={<Players />} />
                <Route path="injuries" element={<Injuries />} />
                <Route path="nba-teams" element={<NbaTeams />} />
                <Route path="box-scores" element={<BoxScores />} />
                <Route path="fantasy-night" element={<FantasyNight />} />
                <Route path="schedule" element={<Schedule />} />
                <Route path="player/:playerId" element={<PlayerProfile />} />
                {FF_FEATURE_STORE && <Route path="feature-store" element={<FeatureStore />} />}
                {/* <Route path="trade-suggestions" element={<TradeSuggestions />} /> */}
                <Route path="player-rankings" element={<PlayerRankings />} />
                <Route path="projections" element={<Projections />} />
                {FF_BOOM_OR_BUST && <Route path="boom-or-bust" element={<BoomOrBust />} />}
                {FF_DRAFT_REPORT && <Route path="draft-report" element={<DraftReport />} />}
                {FF_DRAFT_REPORT && <Route path="fa-report" element={<FaReport />} />}
                {FF_DRAFT_PAGES && <Route path="draft/rankings-adp" element={<AdpPage />} />}
                {FF_DRAFT_PAGES && <Route path="draft/adp" element={<Navigate to="/draft/rankings-adp" replace />} />}
                {FF_DRAFT_PAGES && <Route path="draft/board" element={<DraftBoardPage />} />}
                {FF_DRAFT_PAGES && <Route path="draft/rankings" element={<PreDraftRankingsPage />} />}
                {FF_DRAFT_PAGES && <Route path="draft/mock" element={<MockDraftPage />} />}
                {FF_DRAFT_PAGES && <Route path="draft/movers" element={<MoversPage />} />}
                <Route path="trends" element={<Trends />} />
                <Route path="scatter-map" element={<ShootingMap />} />
                <Route path="shooting-map" element={<ShootingMapRedirect />} />
                {FF_LEAGUE_ACTIVITY && <Route path="activity" element={<LeagueActivity />} />}
                {FF_WITH_WITHOUT && <Route path="with-without" element={<WithWithout />} />}
                <Route path="settings" element={<Settings />} />
                <Route path="minigames" element={<Minigames />} />
                <Route path="minigames/hangman" element={<HangmanGame />} />
                <Route path="minigames/who-he-play-for" element={<WhoHePlayForGame />} />
                <Route path="minigames/who-am-i" element={<WhoAmIGame />} />
                <Route path="minigames/now-you-see-me" element={<NowYouSeeMeGame />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          )}
        </MyTeamProvider>
      </ErrorBoundary>
    </div>
  )
}

export default App
