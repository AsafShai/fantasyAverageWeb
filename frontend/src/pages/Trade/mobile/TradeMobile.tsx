import { useEffect, type ReactNode } from 'react';
import type { CustomDateRange, Player, Team, TimePeriod } from '../../../types/api';
import type { TradeMode } from '../../../hooks/useTradeState';
import { enumParam, useUrlState, type UrlSchema } from '../../../hooks/useUrlState';
import { ensureMobileFonts } from '../../../mobile/fonts';
import { Segmented } from '../../../mobile/ui';
import type { PlayerValueLookup, TradeRankingContext } from '../utils/playerValues';
import { PeriodChips } from './PeriodChips';
import { FreeAgentSideCard, TeamSideCard } from './TradeSideCard';
import { TradeComparisonCard } from './TradeComparisonCard';
import { AddTeamControl } from '../components/AddTeamControl';
import { ExtraTeamColumn } from '../components/ExtraTeamColumn';
import type { DealSide } from '../utils/multiTeam';
import type { ViewMode } from './format';
import './trade-mobile.css';

type Side = 'A' | 'B';
const SIDE_SCHEMA: UrlSchema<{ side: Side }> = { side: enumParam<Side>(['A', 'B'], 'A') };

export interface TradeMobileProps {
  tradeMode: TradeMode;
  setTradeMode: (mode: TradeMode) => void;
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  timePeriod: TimePeriod;
  setTimePeriod: (period: TimePeriod) => void;
  customRange: CustomDateRange | null;
  setCustomRange: (range: CustomDateRange | null) => void;
  periodLabel: string;
  teams: Team[];
  isLoadingTeams: boolean;
  teamsError: unknown;
  teamA: Team | null;
  teamB: Team | null;
  onTeamAChange: (team: Team | null) => void;
  onTeamBChange: (team: Team | null) => void;
  teamAPlayers: Player[];
  teamBPlayers: Player[];
  teamAPendingKeys?: ReadonlySet<string>;
  teamBPendingKeys?: ReadonlySet<string>;
  teamARanks?: Record<string, number>;
  teamBRanks?: Record<string, number>;
  isFetchingTeamA: boolean;
  isFetchingTeamB: boolean;
  teamAError: unknown;
  teamBError: unknown;
  selectedA: Player[];
  selectedB: Player[];
  selectedFreeAgents: Player[];
  onPlayerASelect: (p: Player) => void;
  onPlayerARemove: (p: Player) => void;
  onPlayerBSelect: (p: Player) => void;
  onPlayerBRemove: (p: Player) => void;
  onFreeAgentSelect: (p: Player) => void;
  onFreeAgentRemove: (p: Player) => void;
  freeAgents: Player[];
  isFetchingFreeAgents: boolean;
  freeAgentsError: unknown;
  playerValue?: PlayerValueLookup;
  equalPlayerValue?: PlayerValueLookup;
  weightsAdjusted?: boolean;
  weightKey?: string;
  weights?: Record<string, number>;
  tradeRanking?: TradeRankingContext;
  weightsPanel?: ReactNode;
  selectedBoard?: ReactNode;
  extraTeams?: Team[];
  extraPlayers?: Record<number, Player[]>;
  sendToFor?: (fromTeamId: number) => Team[];
  onAddTeam?: (team: Team) => void;
  onRemoveTeam?: (teamId: number) => void;
  onReplaceTeam?: (fromId: number, team: Team) => void;
  onSelectForTeam?: (teamId: number, player: Player, destinationTeamId?: number) => void;
  onRemoveForTeam?: (teamId: number, player: Player) => void;
  teamsAvailable?: Team[];
  pendingFor?: (teamId: number) => Player[];
  periodRanks?: Map<number, Record<string, number>> | null;
  extraSides?: DealSide[];
  destinations?: Record<string, number>;
}

/**
 * Trade Analyzer on a phone (mobile redesign, step 4). Same controls and data
 * as desktop; the two side columns become one card at a time behind a
 * Team A / Team B switch (kept in the URL as ?side=B), followed by the
 * period chips, the selected players and the comparison.
 */
export function TradeMobile(props: TradeMobileProps) {
  const { tradeMode, viewMode, playerValue, equalPlayerValue, weightsAdjusted, weightKey, weights, tradeRanking, weightsPanel, selectedBoard } = props;
  const [{ side }, setUrl] = useUrlState(SIDE_SCHEMA);
  useEffect(() => { ensureMobileFonts(); }, []);

  const isTeam = tradeMode === 'team';
  const comparison = {
    teamA: props.teamA,
    teamB: isTeam ? props.teamB : null,
    playersA: props.selectedA,
    playersB: isTeam ? props.selectedB : props.selectedFreeAgents,
    viewMode,
    tradeMode,
    periodLabel: props.periodLabel,
    playerValue,
    equalPlayerValue,
    weightsAdjusted,
    weightKey,
    weights,
    tradeRanking,
    extraSides: props.extraSides,
    destinations: props.destinations,
  };
  const multi = isTeam && (props.extraTeams?.length ?? 0) > 0;
  const countA = props.selectedA.length;
  const countB = isTeam ? props.selectedB.length : props.selectedFreeAgents.length;
  const withCount = (label: string, n: number) => (n > 0 ? `${label} (${n})` : label);

  return (
    <div className="mr-root mr-trade">
      <div className="mr-trade-title">
        <h1 className="mr-h1">🔄 Trade Analyzer</h1>
        <p className="mr-meta">
          {isTeam
            ? 'Select players from two teams to analyze potential trades with comprehensive statistical breakdowns'
            : 'Compare your team players against free agents and waivers to find the best pickups'}
        </p>
      </div>

      <Segmented
        label="Trade mode"
        value={tradeMode}
        onChange={props.setTradeMode}
        options={[{ value: 'team', label: '🔄 Team vs Team' }, { value: 'freeAgent', label: '🆓 Team vs Free Agents' }]}
      />
      {weightsPanel}
      {!multi && (
      <Segmented
        label="Side"
        value={side}
        onChange={(s) => setUrl({ side: s })}
        options={[
          { value: 'A', label: withCount(isTeam ? 'Team A' : 'Your Team', countA) },
          { value: 'B', label: withCount(isTeam ? 'Team B' : 'Free Agents', countB) },
        ]}
      />
      )}

      {isTeam && props.teamA && props.teamB && (
        <div className="flex justify-end">
          <AddTeamControl teams={props.teamsAvailable ?? []} onAdd={team => props.onAddTeam?.(team)} />
        </div>
      )}

      {multi ? (
        <>
          <TeamSideCard
            sideId="A"
            title="Team A"
            teams={props.teams}
            selectedTeam={props.teamA}
            onTeamChange={props.onTeamAChange}
            players={props.teamAPlayers}
            pendingKeys={props.teamAPendingKeys}
            selectedPlayers={props.selectedA}
            onPlayerSelect={props.onPlayerASelect}
            onPlayerRemove={props.onPlayerARemove}
            isLoadingTeams={props.isLoadingTeams}
            isLoadingPlayers={props.isFetchingTeamA}
            teamsError={props.teamsError}
            playersError={props.teamAError}
            viewMode={viewMode}
            playerValue={playerValue}
            categoryRanks={props.teamARanks}
            periodLabel={props.periodLabel}
            sendToTeams={props.teamA ? props.sendToFor?.(props.teamA.team_id) : []}
          />
          <TeamSideCard
            sideId="B"
            title="Team B"
            teams={props.teams}
            selectedTeam={props.teamB}
            onTeamChange={props.onTeamBChange}
            players={props.teamBPlayers}
            pendingKeys={props.teamBPendingKeys}
            selectedPlayers={props.selectedB}
            onPlayerSelect={props.onPlayerBSelect}
            onPlayerRemove={props.onPlayerBRemove}
            isLoadingTeams={props.isLoadingTeams}
            isLoadingPlayers={props.isFetchingTeamB}
            teamsError={props.teamsError}
            playersError={props.teamBError}
            viewMode={viewMode}
            playerValue={playerValue}
            categoryRanks={props.teamBRanks}
            periodLabel={props.periodLabel}
            sendToTeams={props.teamB ? props.sendToFor?.(props.teamB.team_id) : []}
          />
          {props.extraTeams?.map((team, index) => (
            <ExtraTeamColumn
              key={team.team_id}
              title={`Team ${String.fromCharCode(67 + index)}`}
              team={team}
              timePeriod={props.timePeriod}
              customRange={props.customRange}
              viewMode={viewMode}
              teams={[team, ...(props.teamsAvailable ?? [])]}
              selectedPlayers={props.extraPlayers?.[team.team_id] ?? []}
              onPlayerSelect={(player, destinationTeamId) => props.onSelectForTeam?.(team.team_id, player, destinationTeamId)}
              onPlayerRemove={(player) => props.onRemoveForTeam?.(team.team_id, player)}
              onTeamChange={(next) => props.onReplaceTeam?.(team.team_id, next)}
              onRemoveTeam={() => props.onRemoveTeam?.(team.team_id)}
              sendToTeams={props.sendToFor?.(team.team_id) ?? []}
              pendingIncoming={props.pendingFor?.(team.team_id) ?? []}
              periodRanks={props.periodRanks?.get(team.team_id)}
              periodLabel={props.periodLabel}
              playerValue={playerValue}
              mobile
            />
          ))}
        </>
      ) : side === 'A' ? (
        <TeamSideCard
          sideId="A"
          title={isTeam ? 'Team A' : 'Your Team'}
          teams={props.teams}
          selectedTeam={props.teamA}
          onTeamChange={props.onTeamAChange}
          players={props.teamAPlayers}
          pendingKeys={props.teamAPendingKeys}
          selectedPlayers={props.selectedA}
          onPlayerSelect={props.onPlayerASelect}
          onPlayerRemove={props.onPlayerARemove}
          isLoadingTeams={props.isLoadingTeams}
          isLoadingPlayers={props.isFetchingTeamA}
          teamsError={props.teamsError}
          playersError={props.teamAError}
          viewMode={viewMode}
          playerValue={playerValue}
          categoryRanks={props.teamARanks}
          periodLabel={props.periodLabel}
        />
      ) : isTeam ? (
        <TeamSideCard
          sideId="B"
          title="Team B"
          teams={props.teams}
          selectedTeam={props.teamB}
          onTeamChange={props.onTeamBChange}
          players={props.teamBPlayers}
          pendingKeys={props.teamBPendingKeys}
          selectedPlayers={props.selectedB}
          onPlayerSelect={props.onPlayerBSelect}
          onPlayerRemove={props.onPlayerBRemove}
          isLoadingTeams={props.isLoadingTeams}
          isLoadingPlayers={props.isFetchingTeamB}
          teamsError={props.teamsError}
          playersError={props.teamBError}
          viewMode={viewMode}
          playerValue={playerValue}
          categoryRanks={props.teamBRanks}
          periodLabel={props.periodLabel}
        />
      ) : (
        <FreeAgentSideCard
          players={props.freeAgents}
          selectedPlayers={props.selectedFreeAgents}
          onPlayerSelect={props.onFreeAgentSelect}
          onPlayerRemove={props.onFreeAgentRemove}
          isLoading={props.isFetchingFreeAgents}
          error={props.freeAgentsError}
          viewMode={viewMode}
          playerValue={playerValue}
        />
      )}

      {/* The period sits with the results it changes, so trying another one needs no scroll back to the top. */}
      <section className="mr-trade-period-bar" aria-label="Stats period">
        <h2 className="mr-trade-h3">Stats period · {props.periodLabel}</h2>
        <PeriodChips
          value={props.timePeriod}
          onChange={props.setTimePeriod}
          customRange={props.customRange}
          onCustomRangeChange={props.setCustomRange}
        />
      </section>

      {selectedBoard}

      <TradeComparisonCard {...comparison} setViewMode={props.setViewMode} />
    </div>
  );
}
