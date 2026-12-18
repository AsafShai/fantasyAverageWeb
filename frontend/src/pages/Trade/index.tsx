import React, { useState, useMemo, useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { useMyTeam } from '../../context/MyTeamContext';
import { useFollowMyTeamValue } from '../../hooks/useFollowMyTeam';
import type { Player, TimePeriod, CustomDateRange } from '../../types/api';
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
import { CategoryWeightsPanel } from '../../components/playerRankings/CategoryWeightsPanel';
import { TradeSelectedBoard } from './components/TradeSelectedBoard';
import { AddTeamControl } from './components/AddTeamControl';
import { ExtraTeamColumn } from './components/ExtraTeamColumn';
import { SendToDialog } from './components/SendToDialog';
import { collectMoves, dealTeams, destinationTeamId, otherDealTeams, teamsAvailableToAdd, type DealSide } from './utils/multiTeam';
import { usePersistedState } from '../../hooks/usePersistedState';
import { DEFAULT_CATEGORIES, type RankingCategory } from '../../utils/playerRankings';
import { FF_ROSTER_LAB } from '../../config/featureFlags';
import { playerKey } from '../../components/rosterLab/rosterMath';
import type { TradeEffectPreset } from '../../components/rosterLab/TradeImpact';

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
    extraTeams,
    extraPlayers,
    destinations,
    addExtraTeam,
    removeExtraTeam,
    replaceExtraTeam,
    selectPlayerForTeam,
    removePlayerForTeam,
    setDestination,
  } = useTradeState(preset);
  const [reroute, setReroute] = useState<{ fromTeamId: number; player: Player } | null>(null);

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
    periodRanks,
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
    <CategoryWeightsPanel
      categories={tradeRanking.categories}
      weights={savedWeights}
      onChange={setSavedWeights}
      note="Same sliders as Player Rankings, saved together. Rank and total Z on this page follow them. Set a category to 0 to punt it. Each category row keeps its own Z."
    />
  );
  const weightKey = weightsAdjusted ? JSON.stringify(savedWeights) : '';
  const multi = tradeMode === 'team' && extraTeams.length > 0;
  const sidesInDeal: DealSide[] = tradeMode === 'team'
    ? [
      ...(teamA ? [{ team: teamA, players: currentSelectedPlayersA }] : []),
      ...(teamB ? [{ team: teamB, players: currentSelectedPlayersB }] : []),
      ...extraTeams.map(team => ({ team, players: extraPlayers[team.team_id] ?? [] })),
    ]
    : [];
  const sendToFor = (fromTeamId: number) => (multi ? otherDealTeams(dealTeams({ teamA, teamB, extraTeams }), fromTeamId) : []);
  const destinationLabel = (player: Player) => {
    if (!multi) return null;
    const toId = destinationTeamId(sidesInDeal, destinations, player.team_id, player);
    return sidesInDeal.find(side => side.team.team_id === toId)?.team.team_name ?? null;
  };
  const receivingSides = tradeMode === 'team'
    ? sidesInDeal.flatMap(side => {
      const moves = collectMoves(sidesInDeal, destinations)
      const incoming = moves.filter(move => move.toTeamId === side.team.team_id)
      if (incoming.length === 0) return []
      return [{
        id: `in-${side.team.team_id}`,
        title: side.team.team_name,
        players: incoming.map(move => move.player),
        onRemove: (player: Player) => {
          const from = incoming.find(move => samePlayer(move.player, player))
          if (!from) return
          if (teamA && from.fromTeamId === teamA.team_id) handlePlayerARemove(player)
          else if (teamB && from.fromTeamId === teamB.team_id) handlePlayerBRemove(player)
          else removePlayerForTeam(from.fromTeamId, player)
        },
      }]
    })
    : undefined
  const selectedBoard = (
    <TradeSelectedBoard
      receivingSides={receivingSides}
      sides={tradeMode === 'team'
        ? [
          { id: 'A', title: teamA?.team_name ?? 'Team A', players: currentSelectedPlayersA, onRemove: handlePlayerARemove },
          { id: 'B', title: teamB?.team_name ?? 'Team B', players: currentSelectedPlayersB, onRemove: handlePlayerBRemove },
          ...extraTeams.map(team => ({
            id: String(team.team_id),
            title: team.team_name,
            players: extraPlayers[team.team_id] ?? [],
            onRemove: (player: Player) => removePlayerForTeam(team.team_id, player),
          })),
        ]
        : [
          { id: 'A', title: teamA?.team_name ?? 'Your team', players: currentSelectedPlayersA, onRemove: handlePlayerARemove },
          { id: 'FA', title: 'Free agents', players: currentSelectedFreeAgents, onRemove: handleFreeAgentRemove },
        ]}
      destinationLabel={multi ? destinationLabel : undefined}
      onEditDestination={multi ? (player) => setReroute({ fromTeamId: player.team_id, player }) : undefined}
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

  // Hands the trade as built over to the Trade Roster Effect page: team A's roster, what it gives and what comes to it.
  const incomingToA = !teamA ? [] : tradeMode === 'team'
    ? collectMoves(sidesInDeal, destinations).filter(move => move.toTeamId === teamA.team_id).map(move => move.player)
    : currentSelectedFreeAgents;
  const effectPreset: TradeEffectPreset | null = FF_ROSTER_LAB && teamA && (currentSelectedPlayersA.length > 0 || incomingToA.length > 0)
    ? { teamId: teamA.team_id, give: currentSelectedPlayersA.filter(p => p.team_id === teamA.team_id).map(playerKey), get: incomingToA.map(playerKey), timePeriod, customRange }
    : null;
  const effectLink = effectPreset && teamA && (
    <div className="mb-4 flex justify-center">
      <Link
        to="/trade-effect"
        state={{ tradeEffect: effectPreset }}
        className="inline-flex items-center gap-2 rounded-lg border border-blue-300 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-500 dark:bg-blue-900/30 dark:text-blue-200 dark:hover:bg-blue-900/50"
      >
        ⚖️ See what this trade does to {teamA.team_name}'s roster →
      </Link>
    </div>
  );

  if (mobile) {
    return (
      <>
      {effectLink && <div className="px-3 pt-3">{effectLink}</div>}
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
        extraTeams={extraTeams}
        extraPlayers={extraPlayers}
        sendToFor={sendToFor}
        onAddTeam={addExtraTeam}
        onRemoveTeam={removeExtraTeam}
        onReplaceTeam={replaceExtraTeam}
        onSelectForTeam={selectPlayerForTeam}
        onRemoveForTeam={removePlayerForTeam}
        teamsAvailable={teamsAvailableToAdd(teams, { teamA, teamB, extraTeams })}
        pendingFor={(teamId) => pendingIncoming.get(teamId) ?? []}
        periodRanks={periodRanks}
        extraSides={extraTeams.map(team => ({ team, players: extraPlayers[team.team_id] ?? [] }))}
        destinations={destinations}
      />
      {reroute && (
        <SendToDialog
          playerName={reroute.player.player_name}
          teams={sendToFor(reroute.fromTeamId)}
          currentTeamId={destinationTeamId(sidesInDeal, destinations, reroute.fromTeamId, reroute.player)}
          onChoose={(teamId) => {
            setDestination(reroute.fromTeamId, reroute.player, teamId)
            setReroute(null)
          }}
          onCancel={() => setReroute(null)}
        />
      )}
    </>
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

      <div className="mb-4">{weightsPanel}</div>

      {tradeMode === 'team' && teamA && teamB && (
        <div className="mb-2 flex justify-end">
          <AddTeamControl teams={teamsAvailableToAdd(teams, { teamA, teamB, extraTeams })} onAdd={addExtraTeam} />
        </div>
      )}

      {/* Trade Sections */}
      <div className={`grid grid-cols-1 gap-4 mb-4 ${extraTeams.length === 0 ? 'xl:grid-cols-2' : extraTeams.length === 1 ? 'xl:grid-cols-3' : 'md:grid-cols-2'}`}>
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
          sendToTeams={teamA ? sendToFor(teamA.team_id) : []}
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
          sendToTeams={teamB ? sendToFor(teamB.team_id) : []}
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
        {tradeMode === 'team' && extraTeams.map((team, index) => (
          <ExtraTeamColumn
            key={team.team_id}
            title={`Team ${String.fromCharCode(67 + index)}`}
            team={team}
            timePeriod={timePeriod}
            customRange={customRange}
            viewMode={viewMode}
            teams={[team, ...teamsAvailableToAdd(teams, { teamA, teamB, extraTeams })]}
            selectedPlayers={extraPlayers[team.team_id] ?? []}
            onPlayerSelect={(player, destinationTeamId) => selectPlayerForTeam(team.team_id, player, destinationTeamId)}
            onPlayerRemove={(player) => removePlayerForTeam(team.team_id, player)}
            onTeamChange={(next) => replaceExtraTeam(team.team_id, next)}
            onRemoveTeam={() => removeExtraTeam(team.team_id)}
            sendToTeams={sendToFor(team.team_id)}
            pendingIncoming={pendingIncoming.get(team.team_id) ?? []}
            periodRanks={periodRanks?.get(team.team_id)}
            periodLabel={periodLabel}
            playerValue={playerValue}
            mobile={false}
          />
        ))}
      </div>

      {/* The period sits with the results it changes, so trying another one needs no scroll back to the top. */}
      <section className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2" aria-label="Stats period">
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-100">Stats period</h2>
        <TimePeriodSelector value={timePeriod} onChange={setTimePeriod} customRange={customRange} onCustomRangeChange={setCustomRange} />
      </section>

      {selectedBoard}

      {effectLink}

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
        extraSides={extraTeams.map(team => ({ team, players: extraPlayers[team.team_id] ?? [] }))}
        destinations={destinations}
      />
      {reroute && (
        <SendToDialog
          playerName={reroute.player.player_name}
          teams={sendToFor(reroute.fromTeamId)}
          currentTeamId={destinationTeamId(sidesInDeal, destinations, reroute.fromTeamId, reroute.player)}
          onChoose={(teamId) => {
            setDestination(reroute.fromTeamId, reroute.player, teamId)
            setReroute(null)
          }}
          onCancel={() => setReroute(null)}
        />
      )}
    </div>
  );
};

export default Trade;