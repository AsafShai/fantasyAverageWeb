import React, { useState, useMemo, useEffect } from 'react';
import { useLocation } from 'react-router';
import { useMyTeam } from '../../context/MyTeamContext';
import { useFollowMyTeamValue } from '../../hooks/useFollowMyTeam';
import type { TimePeriod, CustomDateRange } from '../../types/api';
import { TeamTradeSection } from './components/TeamTradeSection';
import { TradeModeToggle } from './components/TradeModeToggle';
import { FreeAgentSection } from './components/FreeAgentSection';
import { TradeSummaryPanel } from './components/TradeSummaryPanel';
import { useTradeState, type TradePreset } from '../../hooks/useTradeState';
import { samePlayer } from './utils/tradeShare';
import { rosterWithPending } from './utils/pendingIncoming';
import { useTradeData } from '../../hooks/useTradeData';
import TimePeriodSelector from '../../components/TimePeriodSelector';
import { formatShort } from '../../utils/dateRange';
import { useMobileRedesign } from '../../mobile/flag';
import { TradeMobile } from './mobile/TradeMobile';
import { TradeCategoryWeights } from './components/TradeCategoryWeights';
import { TradeSelectedBoard } from './components/TradeSelectedBoard';
import { usePersistedState } from '../../hooks/usePersistedState';
import { DEFAULT_CATEGORIES, type RankingCategory } from '../../utils/playerRankings';

const PERIOD_LABELS: Record<Exclude<TimePeriod, 'custom'>, string> = {
  season: 'Season',
  last_night: 'Last night',
  last_7: 'Last 7 days',
  last_15: 'Last 15 days',
  last_30: 'Last 30 days',
};

const EVEN_WEIGHTS = Object.fromEntries(DEFAULT_CATEGORIES.map(cat => [cat, 1])) as Record<RankingCategory, number>;

export const Trade: React.FC = () => {
  // Set by "Preview in Trade Analyzer" on a pending trade.
  const preset = (useLocation().state as { tradePreset?: TradePreset } | null)?.tradePreset ?? null;
  const [timePeriod, setTimePeriod] = useState<TimePeriod>('season');
  const [customRange, setCustomRange] = useState<CustomDateRange | null>(null);
  const [savedWeights, setSavedWeights] = usePersistedState<Record<RankingCategory, number>>('playerRankings.weights', EVEN_WEIGHTS);

  const {
    teamA,
    teamB,
    selectedPlayersA,
    selectedPlayersB,
    selectedFreeAgents,
    viewMode,
    tradeMode,
    setViewMode,
    setTradeMode,
    handleTeamAChange,
    handlePlayerASelect,
    handlePlayerARemove,
    handleTeamBChange,
    handlePlayerBSelect,
    handlePlayerBRemove,
    handleFreeAgentSelect,
    handleFreeAgentRemove,
  } = useTradeState(preset);

  const {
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
    isFetchingFreeAgents,
    freeAgentsError,
    playerValue,
    equalPlayerValue,
    weightsAdjusted,
    rankedByKey,
    equalRankedByKey,
    tradeRanking,
    pendingIncoming,
  } = useTradeData(teamA, teamB, tradeMode, timePeriod, customRange, savedWeights);

  const sideA = useMemo(
    () => rosterWithPending(teamAData?.players, teamA ? pendingIncoming.get(teamA.team_id) ?? [] : []),
    [teamAData?.players, teamA, pendingIncoming],
  );
  const sideB = useMemo(
    () => rosterWithPending(teamBData?.players, teamB ? pendingIncoming.get(teamB.team_id) ?? [] : []),
    [teamBData?.players, teamB, pendingIncoming],
  );

  const { myTeamId } = useMyTeam();
  const mobile = useMobileRedesign();
  const tradeTarget = teams.some(team => team.team_id === myTeamId) ? myTeamId : null;
  useFollowMyTeamValue(teamA?.team_id ?? null, tradeTarget, (id) => {
    const team = teams.find(item => item.team_id === id);
    if (team) handleTeamAChange(team);
  });

  // Derive selected players from the latest fetched data so stats update
  // immediately when the time period changes, without needing to re-select.
  // teamAData/teamBData/freeAgents already exclude has_data:false players, so a
  // selected player with no data for the active custom range simply drops out
  // here rather than lingering with stale stats.
  const currentSelectedPlayersA = useMemo(() => {
    if (sideA.players.length === 0 || selectedPlayersA.length === 0) return [];
    return selectedPlayersA
      .map(selected => sideA.players.find(p => samePlayer(p, selected)))
      .filter((p): p is NonNullable<typeof p> => p !== undefined);
  }, [selectedPlayersA, sideA.players]);

  const currentSelectedPlayersB = useMemo(() => {
    if (sideB.players.length === 0 || selectedPlayersB.length === 0) return [];
    return selectedPlayersB
      .map(selected => sideB.players.find(p => samePlayer(p, selected)))
      .filter((p): p is NonNullable<typeof p> => p !== undefined);
  }, [selectedPlayersB, sideB.players]);

  const currentSelectedFreeAgents = useMemo(() => {
    if (!freeAgents.length || selectedFreeAgents.length === 0) return [];
    return selectedFreeAgents
      .map(selected => freeAgents.find(p => p.player_name === selected.player_name))
      .filter((p): p is NonNullable<typeof p> => p !== undefined);
  }, [selectedFreeAgents, freeAgents]);

  useEffect(() => {
    if (timePeriod !== 'custom' || !customRange) return
    const excludedA = teamA && sideA.players.length > 0 ? selectedPlayersA.filter(p => !sideA.players.some(tp => tp.player_name === p.player_name)) : []
    const excludedB = teamB && sideB.players.length > 0 ? selectedPlayersB.filter(p => !sideB.players.some(tp => tp.player_name === p.player_name)) : []
    const excludedFA = selectedFreeAgents.filter(p => !freeAgents.some(fp => fp.player_name === p.player_name))
    const allExcluded = [...excludedA, ...excludedB, ...excludedFA]
    if (allExcluded.length > 0) {
      console.warn(
        `${allExcluded.length} selected players excluded from trade valuation (no data for ${customRange.start}–${customRange.end}):`,
        allExcluded.map(p => p.player_name)
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timePeriod, customRange, teamAData, teamBData, freeAgents])

  const periodLabel = timePeriod === 'custom'
    ? (customRange ? `${formatShort(customRange.start)} – ${formatShort(customRange.end)}` : 'Custom range')
    : PERIOD_LABELS[timePeriod];

  const weightsPanel = (
    <TradeCategoryWeights
      categories={tradeRanking.categories}
      weights={savedWeights}
      onChange={setSavedWeights}
    />
  );
  const weightKey = weightsAdjusted ? JSON.stringify(savedWeights) : '';
  const selectedBoard = (
    <TradeSelectedBoard
      sides={tradeMode === 'team'
        ? [
          { id: 'A', title: teamA?.team_name ?? 'Team A', players: currentSelectedPlayersA, onRemove: handlePlayerARemove },
          { id: 'B', title: teamB?.team_name ?? 'Team B', players: currentSelectedPlayersB, onRemove: handlePlayerBRemove },
        ]
        : [
          { id: 'A', title: teamA?.team_name ?? 'Your team', players: currentSelectedPlayersA, onRemove: handlePlayerARemove },
          { id: 'FA', title: 'Free agents', players: currentSelectedFreeAgents, onRemove: handleFreeAgentRemove },
        ]}
      categories={tradeRanking.categories}
      weights={savedWeights}
      playerValue={playerValue}
      equalPlayerValue={equalPlayerValue}
      rankedByKey={rankedByKey}
      equalRankedByKey={equalRankedByKey}
      teams={teams}
      weightsAdjusted={weightsAdjusted}
    />
  );

  if (mobile) {
    return (
      <TradeMobile
        tradeMode={tradeMode}
        setTradeMode={setTradeMode}
        viewMode={viewMode}
        setViewMode={setViewMode}
        timePeriod={timePeriod}
        setTimePeriod={setTimePeriod}
        customRange={customRange}
        setCustomRange={setCustomRange}
        periodLabel={periodLabel}
        teams={teams}
        isLoadingTeams={isLoadingTeams}
        teamsError={teamsError}
        teamA={teamA}
        teamB={teamB}
        onTeamAChange={handleTeamAChange}
        onTeamBChange={handleTeamBChange}
        teamAPlayers={sideA.players}
        teamBPlayers={sideB.players}
        teamAPendingKeys={sideA.pendingKeys}
        teamBPendingKeys={sideB.pendingKeys}
        teamARanks={teamARanks}
        teamBRanks={teamBRanks}
        isFetchingTeamA={isFetchingTeamA}
        isFetchingTeamB={isFetchingTeamB}
        teamAError={teamAError}
        teamBError={teamBError}
        selectedA={currentSelectedPlayersA}
        selectedB={currentSelectedPlayersB}
        selectedFreeAgents={currentSelectedFreeAgents}
        onPlayerASelect={handlePlayerASelect}
        onPlayerARemove={handlePlayerARemove}
        onPlayerBSelect={handlePlayerBSelect}
        onPlayerBRemove={handlePlayerBRemove}
        onFreeAgentSelect={handleFreeAgentSelect}
        onFreeAgentRemove={handleFreeAgentRemove}
        freeAgents={freeAgents}
        isFetchingFreeAgents={isFetchingFreeAgents}
        freeAgentsError={freeAgentsError}
        playerValue={playerValue}
        equalPlayerValue={equalPlayerValue}
        weightsAdjusted={weightsAdjusted}
        weightKey={weightKey}
        weights={savedWeights}
        tradeRanking={tradeRanking}
        weightsPanel={weightsPanel}
        selectedBoard={selectedBoard}
      />
    );
  }

  return (
    <div className="max-w-none mx-auto px-4 py-3">
      {/* Header */}
      <div className="text-center mb-4">
        <h1 className="text-2xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent mb-2">
          🔄 Trade Analyzer
        </h1>
        <p className="text-sm text-gray-600 max-w-2xl mx-auto">
          {tradeMode === 'team'
            ? 'Select players from two teams to analyze potential trades with comprehensive statistical breakdowns'
            : 'Compare your team players against free agents and waivers to find the best pickups'}
        </p>
      </div>

      {/* Mode Toggle */}
      <TradeModeToggle mode={tradeMode} onToggle={setTradeMode} />

      {/* Time Period & Stats Toggles */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap justify-center items-start gap-4 mb-4">
        <TimePeriodSelector value={timePeriod} onChange={setTimePeriod} customRange={customRange} onCustomRangeChange={setCustomRange} />
      </div>

      <div className="mb-4">{weightsPanel}</div>

      {/* Trade Sections */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-4">
        {/* Team A Section */}
        <TeamTradeSection
          title={tradeMode === 'team' ? 'Team A' : 'Your Team'}
          teams={teams}
          selectedTeam={teamA}
          onTeamChange={handleTeamAChange}
          players={sideA.players}
          pendingKeys={sideA.pendingKeys}
          selectedPlayers={currentSelectedPlayersA}
          onPlayerSelect={handlePlayerASelect}
          onPlayerRemove={handlePlayerARemove}
          isLoadingTeams={isLoadingTeams}
          isLoadingPlayers={isFetchingTeamA}
          teamsError={teamsError}
          playersError={teamAError}
          viewMode={viewMode}
          playerValue={playerValue}
          categoryRanks={teamARanks}
          periodLabel={periodLabel}
        />

        {/* Team B Section or Free Agent Section */}
        {tradeMode === 'team' ? (
          <TeamTradeSection
            title="Team B"
            teams={teams}
            selectedTeam={teamB}
            onTeamChange={handleTeamBChange}
            players={sideB.players}
            pendingKeys={sideB.pendingKeys}
            selectedPlayers={currentSelectedPlayersB}
            onPlayerSelect={handlePlayerBSelect}
            onPlayerRemove={handlePlayerBRemove}
            isLoadingTeams={isLoadingTeams}
            isLoadingPlayers={isFetchingTeamB}
            teamsError={teamsError}
            playersError={teamBError}
            viewMode={viewMode}
            playerValue={playerValue}
            categoryRanks={teamBRanks}
            periodLabel={periodLabel}
          />
        ) : (
          <FreeAgentSection
            players={freeAgents}
            selectedPlayers={currentSelectedFreeAgents}
            onPlayerSelect={handleFreeAgentSelect}
            onPlayerRemove={handleFreeAgentRemove}
            isLoading={isFetchingFreeAgents}
            error={freeAgentsError}
            viewMode={viewMode}
            playerValue={playerValue}
          />
        )}
      </div>

      {selectedBoard}

      {/* Trade Summary Panel */}
      <TradeSummaryPanel
        teamA={teamA}
        teamB={tradeMode === 'team' ? teamB : null}
        playersA={currentSelectedPlayersA}
        playersB={tradeMode === 'team' ? currentSelectedPlayersB : currentSelectedFreeAgents}
        viewMode={viewMode}
        tradeMode={tradeMode}
        playerValue={playerValue}
        equalPlayerValue={equalPlayerValue}
        weightsAdjusted={weightsAdjusted}
        weightKey={weightKey}
        weights={savedWeights}
        tradeRanking={tradeRanking}
        periodLabel={periodLabel}
        onViewModeChange={setViewMode}
      />
    </div>
  );
};

export default Trade;