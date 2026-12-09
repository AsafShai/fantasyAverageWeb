import { useMemo } from 'react';
import {
  useGetTeamsListQuery,
  useGetTeamDetailQuery,
  useGetAllPlayersQuery,
  useGetLeagueSummaryQuery,
  useGetRankingsQuery,
  useGetLeagueActivityQuery,
} from '../store/api/fantasyApi';
import type { Team, TeamDetail, Player, TimePeriod, CustomDateRange } from '../types/api';
import type { TradeMode } from './useTradeState';
import { DEFAULT_CATEGORIES, effectiveRankingWeights, weightsDifferFromEven, type RankingCategory, type RankedPlayer } from '../utils/playerRankings';
import { orderCategories } from '../utils/statOrder';
import {
  buildTradeRankingContext,
  playerValueLookup,
  type PlayerValueLookup,
  type TradeRankingContext,
} from '../pages/Trade/utils/playerValues';
import { rankedByPlayer } from '../components/playerRankings/rankingsTableShared';
import { categoryRanksByTeam, periodRankWindow } from '../pages/Trade/utils/periodTeamRanks';
import { pendingIncomingByTeam } from '../pages/Trade/utils/pendingIncoming';

interface UseTradeDataReturn {
  teams: Team[];
  isLoadingTeams: boolean;
  teamsError: unknown;

  teamAData: TeamDetail | undefined;
  isFetchingTeamA: boolean;
  teamAError: unknown;

  teamBData: TeamDetail | undefined;
  isFetchingTeamB: boolean;
  teamBError: unknown;

  /** Each team's category ranks over the selected time period. */
  teamARanks: Record<string, number> | undefined;
  teamBRanks: Record<string, number> | undefined;

  freeAgents: Player[];
  isFetchingFreeAgents: boolean;
  freeAgentsError: unknown;

  /** Rank and z-score of a player among every player in the same period.
   * Follows `weights` (the Player Rankings sliders). */
  playerValue: PlayerValueLookup;

  /** The same lookup with every category at weight 1. */
  equalPlayerValue: PlayerValueLookup;

  /** True when any category weight is not 1. */
  weightsAdjusted: boolean;

  /** Weighted ranking rows for the selected-player table, keyed like player values. */
  rankedByKey: Map<string, RankedPlayer>;
  /** Equal-weight rows, for the Gain columns. */
  equalRankedByKey: Map<string, RankedPlayer>;

  /** Reference pool and categories for bundle per-category Z scores. */
  tradeRanking: TradeRankingContext;

  /** Players each team is about to receive in a pending trade, keyed by team id. */
  pendingIncoming: Map<number, Player[]>;

  /** Category ranks for a non-season window, keyed by team id. Null during the season. */
  periodRanks: Map<number, Record<string, number>> | null;
}

function withoutNoDataPlayers(team: TeamDetail | undefined): TeamDetail | undefined {
  if (!team?.players) return team;
  return { ...team, players: team.players.filter(p => p.has_data !== false) };
}

export const useTradeData = (
  teamA: Team | null,
  teamB: Team | null,
  tradeMode: TradeMode,
  timePeriod: TimePeriod = 'season',
  customRange: CustomDateRange | null = null,
  weights: Record<string, number> = {},
): UseTradeDataReturn => {
  const { data: teams = [], isLoading: isLoadingTeams, error: teamsError } = useGetTeamsListQuery();

  const customParams = timePeriod === 'custom' && customRange
    ? { start: customRange.start, end: customRange.end }
    : {};

  const {
    data: teamADataRaw,
    isFetching: isFetchingTeamA,
    error: teamAError
  } = useGetTeamDetailQuery({ teamId: teamA?.team_id || 0, time_period: timePeriod, ...customParams }, { skip: !teamA });

  const {
    data: teamBDataRaw,
    isFetching: isFetchingTeamB,
    error: teamBError
  } = useGetTeamDetailQuery({ teamId: teamB?.team_id || 0, time_period: timePeriod, ...customParams }, { skip: !teamB || tradeMode === 'freeAgent' });

  const {
    data: allPlayersData,
    isFetching: isFetchingAllPlayers,
    error: allPlayersError
  } = useGetAllPlayersQuery({ page: 1, limit: 1200, time_period: timePeriod, ...customParams });

  // Team category ranks over the same period as the player stats.
  const { data: summary } = useGetLeagueSummaryQuery();
  const rankWindow = periodRankWindow(timePeriod, customRange, summary?.season_start, summary?.data_date);
  const needsSummary = timePeriod !== 'season' && timePeriod !== 'custom' && !summary;
  const { currentData: periodRankings } = useGetRankingsQuery(rankWindow ?? {}, {
    skip: !rankWindow || needsSummary || (!teamA && !teamB),
  });
  const periodRanks = useMemo(
    () => (timePeriod === 'season' ? null : categoryRanksByTeam(periodRankings)),
    [timePeriod, periodRankings],
  );
  const { data: activity } = useGetLeagueActivityQuery();

  const teamAData = useMemo(() => withoutNoDataPlayers(teamADataRaw), [teamADataRaw]);
  const teamBData = useMemo(() => withoutNoDataPlayers(teamBDataRaw), [teamBDataRaw]);

  // Team detail's ranks are season-to-date. For any other period use the
  // team's ranks over that window; with none yet (still loading, or the team
  // has no games in it) leave them out rather than show season ones.
  const ranksFor = (team: TeamDetail | undefined) =>
    periodRanks ? (team ? periodRanks.get(team.team.team_id) : undefined) : team?.category_ranks;
  const teamARanks = ranksFor(teamAData);
  const teamBRanks = ranksFor(teamBData);

  const freeAgents = useMemo(() => {
    if (tradeMode !== 'freeAgent' || !allPlayersData?.players) return [];
    return allPlayersData.players.filter(
      player => player.has_data !== false && (player.status === 'FREEAGENT' || player.status === 'WAIVERS')
    );
  }, [tradeMode, allPlayersData]);

  // Every player in the period, also behind the rank and z-score shown for
  // each player in the trade (team mode included).
  const tradeRankingBundle = useMemo(() => {
    const categories = orderCategories(allPlayersData?.categories?.length ? allPlayersData.categories : DEFAULT_CATEGORIES);
    const reverseCategories = new Set(allPlayersData?.reverse_categories ?? []);
    const players = allPlayersData?.players ?? [];
    const equal = buildTradeRankingContext(players, categories, reverseCategories);
    const effective = effectiveRankingWeights(categories, weights as Record<RankingCategory, number>);
    const adjusted = weightsDifferFromEven(categories, effective);
    const weighted = adjusted
      ? buildTradeRankingContext(players, categories, reverseCategories, effective)
      : equal;
    return { equal, weighted, adjusted };
  }, [allPlayersData, weights]);

  const playerValue = useMemo(
    () => playerValueLookup(tradeRankingBundle.weighted.values),
    [tradeRankingBundle.weighted.values],
  );
  const equalPlayerValue = useMemo(
    () => playerValueLookup(tradeRankingBundle.equal.values),
    [tradeRankingBundle.equal.values],
  );

  const rankedByKey = useMemo(
    () => rankedByPlayer(tradeRankingBundle.weighted.ranked),
    [tradeRankingBundle.weighted.ranked],
  );
  const equalRankedByKey = useMemo(
    () => rankedByPlayer(tradeRankingBundle.equal.ranked),
    [tradeRankingBundle.equal.ranked],
  );

  const pendingIncoming = useMemo(
    () => pendingIncomingByTeam(activity?.pending_trades, allPlayersData?.players ?? []),
    [activity?.pending_trades, allPlayersData?.players],
  );

  const tradeRanking: TradeRankingContext = useMemo(() => ({
    referencePool: tradeRankingBundle.equal.referencePool,
    categories: tradeRankingBundle.equal.categories,
    reverseCategories: tradeRankingBundle.equal.reverseCategories,
  }), [tradeRankingBundle.equal]);

  return {
    teams,
    isLoadingTeams,
    teamsError,
    teamAData,
    isFetchingTeamA,
    teamAError,
    teamBData,
    isFetchingTeamB,
    teamBError,
    teamARanks,
    teamBRanks,
    freeAgents,
    isFetchingFreeAgents: isFetchingAllPlayers,
    freeAgentsError: allPlayersError,
    playerValue,
    equalPlayerValue,
    weightsAdjusted: tradeRankingBundle.adjusted,
    rankedByKey,
    equalRankedByKey,
    tradeRanking,
    pendingIncoming,
    periodRanks,
  };
};
