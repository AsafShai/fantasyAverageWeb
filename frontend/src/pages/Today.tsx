import { useGetLeagueSummaryQuery, useGetRankChangesQuery, useGetRankingsQuery, useGetTodayHubQuery } from '../store/api/fantasyApi'
import { liveMoment } from '../utils/live'
import { topTeamsMeta } from '../utils/liveTonight'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import DeadlineCountdown from '../components/DeadlineCountdown'
import RankMovers from '../components/today/RankMovers'
import RosterHealth from '../components/today/RosterHealth'
import BenchedStars from '../components/today/BenchedStars'
import LeagueAverages from '../components/today/LeagueAverages'
import TopTeams from '../components/today/TopTeams'
import { getErrorMessage } from '../utils/errorMessage'
import { FF_LEAGUE_ACTIVITY } from '../config/featureFlags'
import LatestMovesCard from '../components/activity/LatestMovesCard'
import LiveBadge from '../components/live/LiveBadge'
import { useLiveQuery } from '../hooks/useLiveQuery'
import { useMobileRedesign } from '../mobile/flag'
import MobileToday from '../mobile/today/MobileToday'
import { DailyRecapShare } from '../components/today/DailyRecapShare'

function formatSlate(slateDate: string | null): string {
  if (!slateDate) return 'No games scheduled'
  return new Date(slateDate + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

const DesktopToday = () => {
  const { data: summary, error: summaryError, isLoading: summaryLoading } = useLiveQuery(useGetLeagueSummaryQuery, undefined)
  const { data: rankings, error: rankingsError, isLoading: rankingsLoading } = useLiveQuery(useGetRankingsQuery, {})
  const { data: hub, isLoading: hubLoading, isError: hubError } = useLiveQuery(useGetTodayHubQuery, undefined, {
    // Polling stops with the last live game, before the nightly records the
    // night: coming back to the app asks again (the backend answers from memory).
    refetchOnFocus: true,
    refetchOnReconnect: true,
  })
  // Top 5's "change tonight": only fetched while tonight is live (the page showed no deltas before).
  const tonight = !!liveMoment(rankings?.live)
  const { data: changes } = useLiveQuery(useGetRankChangesQuery, 'averages' as const, { skip: !tonight })

  if (summaryLoading || rankingsLoading) {
    return <LoadingSpinner />
  }

  if (summaryError || rankingsError) {
    return <ErrorMessage message={getErrorMessage(summaryError ?? rankingsError, 'Failed to load dashboard data')} />
  }

  const topTeams = rankings?.averages_rankings.slice(0, 5) || []

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 sm:space-y-6 sm:px-6 lg:px-8">
      <DeadlineCountdown deadline={summary?.trade_deadline ?? null} />

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-col">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-bold text-gray-900 sm:text-2xl dark:text-gray-50">Today</h1>
            <DailyRecapShare seasonStart={summary?.season_start} />
          </div>
          <LiveBadge live={summary?.live} espnUpdatedAt={summary?.espn_updated_at} align="left" />
        </div>
        <span className="text-[11px] text-gray-400 sm:text-xs dark:text-gray-500">
          {hub
            ? `${formatSlate(hub.slate_date)} · ${hub.games_count} ${hub.games_count === 1 ? 'game' : 'games'}`
            : hubError
              ? 'slate unavailable'
              : 'loading slate…'}
        </span>
      </div>

      {hubLoading ? (
        <LoadingSpinner />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[2fr_3fr]">
          <RankMovers movers={hub?.movers ?? []} tonightMovers={hub?.tonight_movers} live={hub?.live} />
          <div className="min-w-0">
            <RosterHealth
              slateDate={hub?.slate_date ?? null}
              gamesCount={hub?.games_count ?? 0}
              teams={hub?.roster_health ?? []}
            />
          </div>
        </div>
      )}

      <BenchedStars />

      {FF_LEAGUE_ACTIVITY && <LatestMovesCard />}

      {summary && <LeagueAverages summary={summary} />}

      <TopTeams
        teams={topTeams}
        meta={tonight && changes?.live?.active ? topTeamsMeta(rankings?.live) : null}
        deltas={new Map((changes?.teams ?? []).map(t => [t.team_id, t.total_delta ?? 0]))}
      />
    </div>
  )
}

/** Phones with the redesign on get the mobile page; everyone else today's layout. */
const Today = () => (useMobileRedesign() ? <MobileToday /> : <DesktopToday />)

export default Today
