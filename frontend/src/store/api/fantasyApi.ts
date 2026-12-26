import { createApi, defaultSerializeQueryArgs, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import type { LeagueRankings, TeamDetail, LeagueSummary, HeatmapData, LeagueShotsData, TeamPlayers, Team, TradeSuggestionsResponse, PaginatedPlayers, TimePeriod, RankingsOverTimeResponse, OverTimeSource, NbaTeamInfo, TeamDepthChart, TeamB2bRestResponse, NbaPlayerBio, NbaPlayerStatsResponse, PlayerMatchup, ProjectionStats, TeamMinutesPlayer, PlayerNextGameProjection, PlayersListResponse, PlayerStoreState, TeamsListResponse, TeamStoreState, DraftReport, MinutesResponse, UsageResponse, RegressionResponse, RegressionMode, ShootingBreakdownResponse, GameLogResponse, ScheduleResponse, TeamGameResult, AdpResponse, AdpIndexResponse, AdpQueryArgs, AdpIndexQueryArgs, AdpMoversResponse, AdpMoversQueryArgs, TodayHub, RecapNight, RankChanges, NightSurprises, PeriodSurprises, PlayerGameLogResponse, PlayerSeasonHistoryResponse, CategoryResponse, RosterDay, NextGames, LineupSlots } from '../../types/api';
import { fetchEarly } from '../../boot/earlyRequests';
import { API_BASE_URL } from '../../config/api';
import type { InjuryBadgesResponse, InjuryRecord } from '../../types/injury';
import type { GameSlug, LeaderboardRow, MinigamePlayerBundle } from '../../minigames/types';
import type { EstimatorResults } from '../../types/estimator';
import type { LeagueActivity, LatestMoves, PlayerLeagueHistory } from '../../types/activity';
import type { BoxScoreboard, CurrentNight, GameBoxScore, NbaSeasonWindow, SlateValues } from '../../types/boxScore';
import type { WithWithoutTeams, WithWithoutTeamSeason } from '../../types/withWithout';

type AllPlayersArgs = { page?: number; limit?: number; time_period?: TimePeriod; start?: string; end?: string };

// The request getAllPlayers sends for these args, defaults filled in. Pages ask
// for the same list with and without the default page/time_period spelled out;
// keying the cache on this instead of the raw args lets them share one fetch.
function allPlayersParams({ page = 1, limit = 500, time_period = 'season', start, end }: AllPlayersArgs = {}) {
  return { page, limit, time_period, ...(start ? { start } : {}), ...(end ? { end } : {}) };
}

export const fantasyApi = createApi({
  reducerPath: 'fantasyApi',
  baseQuery: fetchBaseQuery({
    baseUrl: API_BASE_URL,
    // The page's first requests are already on their way (src/boot).
    fetchFn: (request) => fetchEarly(request as Request),
  }),
  tagTypes: ['Rankings', 'Team', 'League', 'Heatmap', 'Shots', 'Teams', 'TradeSuggestions', 'Players', 'Estimator', 'MinigameLeaderboard'],
  endpoints: (builder) => ({
    getRankings: builder.query<LeagueRankings, { sortBy?: string; order?: string; startDate?: string; endDate?: string; settled?: boolean; playedOnly?: boolean }>({
      query: ({ sortBy, order = 'asc', startDate, endDate, settled, playedOnly } = {}) => ({
        url: '/rankings',
        params: {
          sort_by: sortBy,
          order,
          ...(startDate ? { start_date: startDate } : {}),
          ...(endDate ? { end_date: endDate } : {}),
          ...(settled ? { settled: true } : {}),
          ...(playedOnly ? { played_only: true } : {}),
        },
      }),
      providesTags: ['Rankings'],
      keepUnusedDataFor: 300,
    }),
    getTeamDetail: builder.query<TeamDetail, { teamId: number; time_period?: TimePeriod; start?: string; end?: string }>({
      query: ({ teamId, time_period = 'season', start, end }) => ({
        url: `/teams/${teamId}`,
        params: { time_period, ...(start ? { start } : {}), ...(end ? { end } : {}) },
      }),
      keepUnusedDataFor: 300,
    }),
    getTeamRosterDay: builder.query<RosterDay, { teamId: number; date?: string }>({
      query: ({ teamId, date }) => ({
        url: `/teams/${teamId}/roster-day`,
        params: date ? { date } : {},
      }),
      // Past days never change; today is refetched when the page is revisited.
      keepUnusedDataFor: 300,
    }),
    getLeagueSummary: builder.query<LeagueSummary, void>({
      query: () => '/league/summary',
      providesTags: ['League'],
      keepUnusedDataFor: 300,
    }),
    getHeatmapData: builder.query<HeatmapData, { startDate?: string; endDate?: string }>({
      query: ({ startDate, endDate } = {}) => ({
        url: '/analytics/heatmap',
        params: { ...(startDate ? { start_date: startDate } : {}), ...(endDate ? { end_date: endDate } : {}) },
      }),
      providesTags: ['Heatmap'],
    }),
    // getCategoryRankings: builder.query<any, string>({
    //   query: (category) => `/rankings/category/${category}`,
    //   providesTags: ['Rankings'],
    // }),
    getTodayHub: builder.query<TodayHub, void>({
      query: () => '/league/today',
      providesTags: ['League'],
      keepUnusedDataFor: 300,
    }),
    // The daily recap's night: only a night that is completely finished.
    getRecapNight: builder.query<RecapNight, void>({
      query: () => '/league/recap-night',
      providesTags: ['League'],
      keepUnusedDataFor: 60,
    }),
    getRankChanges: builder.query<RankChanges, 'averages' | 'totals' | { mode?: 'averages' | 'totals'; settled?: boolean; night?: string }>({
      query: (arg) => {
        const mode = typeof arg === 'string' ? arg : (arg.mode ?? 'averages')
        const settled = typeof arg === 'string' ? false : !!arg.settled
        // With settled: that night's moves (the recap's night), not whatever the latest pair is.
        const night = typeof arg === 'string' || !settled ? undefined : arg.night
        return { url: '/league/rank-changes', params: { mode, ...(settled ? { settled: true } : {}), ...(night ? { night } : {}) } }
      },
      providesTags: ['Rankings'],
      keepUnusedDataFor: 300,
    }),
    getLeagueShots: builder.query<LeagueShotsData, void>({
      query: () => '/league/shots',
      providesTags: ['Shots'],
    }),
    getLineupSlots: builder.query<LineupSlots, void>({
      query: () => '/league/lineup-slots',
      keepUnusedDataFor: 60,
    }),
    getTeamsList: builder.query<Team[], void>({
      query: () => '/teams/',
      providesTags: ['Teams'],
    }),
    getTeamPlayers: builder.query<TeamPlayers, number>({
      query: (teamId) => `/teams/${teamId}/players`,
      providesTags: ['Team'],
    }),
    getTradeSuggestions: builder.query<TradeSuggestionsResponse, number>({
      query: (teamId) => `/trades/suggestions/${teamId}`,
      keepUnusedDataFor: 0,
    }),
    getAllPlayers: builder.query<PaginatedPlayers, AllPlayersArgs>({
      query: (args) => ({
        url: '/players/',
        params: allPlayersParams(args),
      }),
      serializeQueryArgs: ({ queryArgs, endpointDefinition, endpointName }) =>
        defaultSerializeQueryArgs({ queryArgs: allPlayersParams(queryArgs), endpointDefinition, endpointName }),
      keepUnusedDataFor: 300,
    }),
    getRankingsOverTime: builder.query<RankingsOverTimeResponse, { source?: OverTimeSource; teamIds?: number[] }>({
      query: ({ source = 'rankings_avg', teamIds } = {}) => ({
        url: '/analytics/over-time',
        params: { source, ...(teamIds && teamIds.length > 0 ? { team_ids: teamIds.join(',') } : {}) },
      }),
    }),
    getEstimatorResults: builder.query<EstimatorResults, void>({
      query: () => '/estimator/results',
      providesTags: ['Estimator'],
    }),
    getNbaTeamsList: builder.query<NbaTeamInfo[], void>({
      query: () => '/nba-teams/',
    }),
    getNbaTeamDepthChart: builder.query<TeamDepthChart, string>({
      query: (teamId) => `/nba-teams/${teamId}/depthchart`,
    }),
    getNbaTeamB2bRest: builder.query<TeamB2bRestResponse, string>({
      query: (teamId) => `/nba-teams/${teamId}/b2b-rest`,
      keepUnusedDataFor: 600,
    }),
    getTeamResults: builder.query<TeamGameResult[], string>({
      query: (teamId) => `/nba-teams/${teamId}/results`,
      keepUnusedDataFor: 600,
    }),
    getSchedule: builder.query<ScheduleResponse, void>({
      query: () => '/nba/schedule',
      keepUnusedDataFor: 86400,
    }),
    getNextGames: builder.query<NextGames, void>({
      query: () => '/nba/next-games',
      keepUnusedDataFor: 600,
    }),
    getNbaSeasonWindow: builder.query<NbaSeasonWindow, void>({
      query: () => '/nba/season',
      keepUnusedDataFor: 86400,
    }),
    getBoxScoreboard: builder.query<BoxScoreboard, string>({
      query: (date) => ({ url: '/nba/scoreboard', params: { date } }),
      keepUnusedDataFor: 120,
    }),
    // No date: the backend picks the night (see CurrentNight).
    getCurrentNight: builder.query<CurrentNight, void>({
      query: () => '/nba/scoreboard',
      keepUnusedDataFor: 60,
    }),
    getBoxSlateValues: builder.query<SlateValues, string>({
      query: (date) => ({ url: '/nba/scoreboard/values', params: { date } }),
      keepUnusedDataFor: 120,
    }),
    getWithWithoutTeams: builder.query<WithWithoutTeams, void>({
      query: () => '/nba/with-without/teams',
      keepUnusedDataFor: 600,
    }),
    getWithWithoutTeam: builder.query<WithWithoutTeamSeason, number>({
      query: (teamId) => `/nba/with-without/${teamId}`,
      keepUnusedDataFor: 600,
    }),
    getGameBoxScore: builder.query<GameBoxScore, string>({
      query: (gameId) => `/nba/games/${gameId}/boxscore`,
      keepUnusedDataFor: 60,
    }),
    getNbaPlayer: builder.query<NbaPlayerBio, string>({
      query: (playerId) => `/nba-players/${playerId}`,
      keepUnusedDataFor: 3600,
    }),
    getNbaPlayerGames: builder.query<PlayerGameLogResponse, string>({
      query: (playerId) => `/nba-players/${playerId}/games`,
      keepUnusedDataFor: 300,
    }),
    getNbaPlayerSeasons: builder.query<PlayerSeasonHistoryResponse, string>({
      query: (playerId) => `/nba-players/${playerId}/seasons`,
      keepUnusedDataFor: 3600,
    }),
    getNbaPlayerStats: builder.query<
      NbaPlayerStatsResponse,
      { playerId: string; time_period?: TimePeriod; start?: string; end?: string }
    >({
      query: ({ playerId, time_period = 'season', start, end }) => ({
        url: `/nba-players/${playerId}/stats`,
        params: { time_period, ...(start ? { start } : {}), ...(end ? { end } : {}) },
      }),
      keepUnusedDataFor: 300,
    }),
    getMatchupsToday: builder.query<PlayerMatchup[], string | void>({
      query: (date) => date ? `/matchups/today?date=${date}` : '/matchups/today',
    }),
    getInjuryRecords: builder.query<InjuryRecord[], void>({
      query: () => '/injuries/',
      keepUnusedDataFor: 120,
    }),
    /** Badges for one ET day (YYYY-MM-DD; today when omitted). */
    getInjuryBadges: builder.query<InjuryBadgesResponse, string | { includeAvailable: true } | void>({
      query: (arg) => ({
        url: '/injuries/badges',
        params: typeof arg === 'string' ? { date: arg } : arg ? { include_available: true } : {},
      }),
      keepUnusedDataFor: 120,
    }),
    getMatchupDates: builder.query<string[], void>({
      query: () => '/matchups/dates',
    }),
    getUpcomingDates: builder.query<string[], void>({
      query: () => '/matchups/upcoming-dates',
    }),
    getCurrentSlateDate: builder.query<string | null, void>({
      query: () => '/matchups/current-slate-date',
    }),
    getPlayerNextGameProjection: builder.query<PlayerNextGameProjection, string>({
      query: (playerId) => `/projections/player/${playerId}`,
    }),
    predictProjection: builder.mutation<{ stats: ProjectionStats }, { player_name: string; opponent: string; is_home: boolean; minutes: number; team?: string; out_teammates?: string[] }>({
      query: (body) => ({ url: '/projections/predict', method: 'POST', body }),
    }),
    /** One team's default minutes and projections when exactly `out` do not play. */
    teamMinutes: builder.mutation<TeamMinutesPlayer[], { team: string; out: string[]; game_date?: string | null }>({
      query: (body) => ({ url: '/matchups/team-minutes', method: 'POST', body }),
    }),
    getFeatureStorePlayers: builder.query<PlayersListResponse, void>({
      query: () => '/feature-store/players',
    }),
    getFeatureStorePlayerState: builder.query<PlayerStoreState, number>({
      query: (playerId) => `/feature-store/players/${playerId}/state`,
    }),
    getFeatureStoreTeams: builder.query<TeamsListResponse, void>({
      query: () => '/feature-store/teams',
    }),
    getFeatureStoreTeamState: builder.query<TeamStoreState, number>({
      query: (teamId) => `/feature-store/teams/${teamId}/state`,
    }),
    getDraftReport: builder.query<DraftReport, void>({
      query: () => '/league/draft-report',
      keepUnusedDataFor: 3600,
    }),
    /** `weights` as weightsParam gives them; without them every category counts the same. */
    getLeagueActivity: builder.query<LeagueActivity, string | void>({
      query: (weights) => ({ url: '/league/activity', params: weights ? { weights } : undefined }),
      keepUnusedDataFor: 300,
    }),
    getPlayerLeagueHistory: builder.query<PlayerLeagueHistory, { playerId: string; weights?: string }>({
      query: ({ playerId, weights }) => ({ url: `/league/players/${playerId}/history`, params: weights ? { weights } : undefined }),
      keepUnusedDataFor: 300,
    }),
    getLatestMoves: builder.query<LatestMoves, number | void>({
      query: (limit) => ({ url: '/league/activity/latest', params: { limit: limit ?? 8 } }),
      keepUnusedDataFor: 300,
    }),
    getAdp: builder.query<AdpResponse, AdpQueryArgs | void>({
      query: (args) => {
        const a = args ?? {}
        return {
          url: '/adp',
          params: {
            ...(a.ids
              ? { ids: a.ids }
              : {
                  page: a.page ?? 1,
                  page_size: a.page_size ?? 50,
                  sort: a.sort ?? 'blend',
                  sort_dir: a.sort_dir ?? 'asc',
                  ...(a.q ? { q: a.q } : {}),
                  ...(a.team ? { team: a.team } : {}),
                  ...(a.pos ? { pos: a.pos } : {}),
                  ...(a.sites ? { sites: a.sites } : {}),
                  ...(a.rank_sites ? { rank_sites: a.rank_sites } : {}),
                  ...(a.metric ? { metric: a.metric } : {}),
                }),
            ranked_only: a.ranked_only ?? true,
            ...(a.include_stats === false ? { include_stats: false } : {}),
          },
        }
      },
      keepUnusedDataFor: 600,
    }),
    getAdpIndex: builder.query<AdpIndexResponse, AdpIndexQueryArgs | void>({
      query: (args) => {
        const a = args ?? {}
        return {
          url: '/adp/index',
          params: {
            ...(a.sites ? { sites: a.sites } : {}),
            ...(a.rank_sites ? { rank_sites: a.rank_sites } : {}),
            ...(a.metric ? { metric: a.metric } : {}),
          },
        }
      },
      keepUnusedDataFor: 600,
    }),
    getAdpMovers: builder.query<AdpMoversResponse, AdpMoversQueryArgs>({
      query: (a) => ({
        url: '/adp/movers',
        params: {
          metric: a.metric,
          mode: a.mode,
          top: a.top,
          ...(a.sites ? { sites: a.sites } : {}),
          ...(a.from_date ? { from_date: a.from_date } : {}),
          ...(a.to_date ? { to_date: a.to_date } : {}),
          ...(a.limit != null ? { limit: a.limit } : {}),
        },
      }),
      keepUnusedDataFor: 600,
    }),
    getTrendsMinutes: builder.query<MinutesResponse, { windowDays?: number }>({
      query: ({ windowDays = 15 } = {}) => ({ url: '/trends/minutes', params: { window_days: windowDays } }),
      keepUnusedDataFor: 600,
    }),
    getTrendsUsage: builder.query<UsageResponse, { windowDays?: number }>({
      query: ({ windowDays = 15 } = {}) => ({ url: '/trends/usage', params: { window_days: windowDays } }),
      keepUnusedDataFor: 600,
    }),
    getTrendsCategories: builder.query<CategoryResponse, { windowDays?: number }>({
      query: ({ windowDays = 15 } = {}) => ({ url: '/trends/categories', params: { window_days: windowDays } }),
      keepUnusedDataFor: 600,
    }),
    getTrendsRegression: builder.query<RegressionResponse, { windowDays?: number; baselineSeasons?: number; mode?: RegressionMode }>({
      query: ({ windowDays = 15, baselineSeasons = 2, mode = 'season' } = {}) => ({
        url: '/trends/regression',
        params: { window_days: windowDays, baseline_seasons: baselineSeasons, mode },
      }),
      keepUnusedDataFor: 600,
    }),
    getTrendGameLog: builder.query<GameLogResponse, { playerId: number; windowDays?: number; baselineSeasons?: number; mode?: RegressionMode }>({
      query: ({ playerId, windowDays = 15, baselineSeasons = 2, mode = 'season' }) => ({
        url: `/trends/player/${playerId}/gamelog`,
        params: { window_days: windowDays, baseline_seasons: baselineSeasons, mode },
      }),
      keepUnusedDataFor: 600,
    }),
    getShootingBreakdown: builder.query<
      ShootingBreakdownResponse,
      { playerId: number; time_period?: TimePeriod; start?: string; end?: string }
    >({
      query: ({ playerId, time_period = 'season', start, end }) => ({
        url: `/trends/player/${playerId}/shooting-breakdown`,
        params: { time_period, ...(start ? { start } : {}), ...(end ? { end } : {}) },
      }),
      keepUnusedDataFor: 600,
    }),
    getLatestSurprises: builder.query<NightSurprises, void>({
      query: () => '/surprises/latest',
      keepUnusedDataFor: 600,
    }),
    getSurprisesForDate: builder.query<NightSurprises, string>({
      query: (date) => `/surprises/${date}`,
      keepUnusedDataFor: 600,
    }),
    getSurprisesForPeriod: builder.query<PeriodSurprises, { start: string; end: string; minScore: number }>({
      query: ({ start, end, minScore }) => ({
        url: '/surprises/period',
        params: { start, end, min_score: minScore },
      }),
    }),
    getSurpriseDates: builder.query<string[], void>({
      query: () => '/surprises/dates',
      keepUnusedDataFor: 600,
    }),
    getMinigamePlayers: builder.query<MinigamePlayerBundle, void>({
      query: () => '/minigames/players',
      keepUnusedDataFor: 3600,
    }),
    getMinigameLeaderboard: builder.query<{ rows: LeaderboardRow[] }, GameSlug>({
      query: (gameSlug) => `/minigames/${gameSlug}/leaderboard`,
      providesTags: (_r, _e, slug) => [{ type: 'MinigameLeaderboard', id: slug }],
    }),
    checkMinigameQualify: builder.mutation<
      { qualifies: boolean },
      { gameSlug: GameSlug; bestStreak: number; hintsUsed?: number }
    >({
      query: ({ gameSlug, bestStreak, hintsUsed }) => ({
        url: `/minigames/${gameSlug}/leaderboard/qualify`,
        method: 'POST',
        body: { bestStreak, ...(hintsUsed !== undefined ? { hintsUsed } : {}) },
      }),
    }),
    submitMinigameLeaderboard: builder.mutation<
      { rows: LeaderboardRow[] },
      { gameSlug: GameSlug; displayName: string; bestStreak: number; hintsUsed?: number }
    >({
      query: ({ gameSlug, displayName, bestStreak, hintsUsed }) => ({
        url: `/minigames/${gameSlug}/leaderboard`,
        method: 'POST',
        body: { displayName, bestStreak, ...(hintsUsed !== undefined ? { hintsUsed } : {}) },
      }),
      invalidatesTags: (_r, _e, arg) => [{ type: 'MinigameLeaderboard', id: arg.gameSlug }],
    }),
  }),
});

export const {
  useGetWithWithoutTeamsQuery,
  useGetWithWithoutTeamQuery,
  useGetLeagueActivityQuery,
  useGetLatestMovesQuery,
  useGetPlayerLeagueHistoryQuery,
  useGetRankingsQuery,
  useGetTeamDetailQuery,
  useGetTeamRosterDayQuery,
  useGetLeagueSummaryQuery,
  useGetHeatmapDataQuery,
  // useGetCategoryRankingsQuery,
  useGetTodayHubQuery,
  useGetRecapNightQuery,
  useGetRankChangesQuery,
  useGetLeagueShotsQuery,
  useGetTeamsListQuery,
  useGetTeamPlayersQuery,
  useGetTradeSuggestionsQuery,
  useGetAllPlayersQuery,
  useGetRankingsOverTimeQuery,
  useGetEstimatorResultsQuery,
  useGetNbaTeamsListQuery,
  useGetNbaTeamDepthChartQuery,
  useGetNbaTeamB2bRestQuery,
  useGetScheduleQuery,
  useGetNextGamesQuery,
  useGetLineupSlotsQuery,
  useGetTeamResultsQuery,
  useGetNbaSeasonWindowQuery,
  useGetBoxScoreboardQuery,
  useGetCurrentNightQuery,
  useGetGameBoxScoreQuery,
  useGetBoxSlateValuesQuery,
  useGetNbaPlayerQuery,
  useGetNbaPlayerGamesQuery,
  useGetNbaPlayerSeasonsQuery,
  useGetNbaPlayerStatsQuery,
  useGetMatchupsTodayQuery,
  useGetInjuryRecordsQuery,
  useGetInjuryBadgesQuery,
  useGetMatchupDatesQuery,
  useGetUpcomingDatesQuery,
  useGetCurrentSlateDateQuery,
  useGetPlayerNextGameProjectionQuery,
  usePredictProjectionMutation,
  useTeamMinutesMutation,
  useGetFeatureStorePlayersQuery,
  useGetFeatureStorePlayerStateQuery,
  useGetFeatureStoreTeamsQuery,
  useGetFeatureStoreTeamStateQuery,
  useGetDraftReportQuery,
  useGetAdpQuery,
  useLazyGetAdpQuery,
  useGetAdpIndexQuery,
  useGetAdpMoversQuery,
  useGetTrendsMinutesQuery,
  useGetTrendsUsageQuery,
  useGetTrendsRegressionQuery,
  useGetTrendsCategoriesQuery,
  useGetTrendGameLogQuery,
  useGetShootingBreakdownQuery,
  useGetLatestSurprisesQuery,
  useGetSurprisesForDateQuery,
  useGetSurprisesForPeriodQuery,
  useGetSurpriseDatesQuery,
  useGetMinigamePlayersQuery,
  useGetMinigameLeaderboardQuery,
  useCheckMinigameQualifyMutation,
  useSubmitMinigameLeaderboardMutation,
} = fantasyApi;
