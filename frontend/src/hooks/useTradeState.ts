import { useState, useCallback } from 'react';
import type { Player, Team } from '../types/api';
import {
  addExtraTeam,
  removeExtraTeam,
  replaceExtraTeam,
  removeSelectedPlayer,
  selectPlayer,
  setPlayerDestination,
  type MultiDeal,
} from '../pages/Trade/utils/multiTeam';

export type TradeMode = 'team' | 'freeAgent';

type PresetPlayer = Pick<Player, 'player_name' | 'player_id'>;

/** Where the analyzer starts: each side's team and the players it gives up.
 * Players are matched against the team's roster by id, then by name. The phone
 * player sheet starts it with one side only, or in free-agent mode with the
 * free agent already picked. */
export interface TradeStart {
  teamA: Team | null;
  teamB: Team | null;
  playersA: PresetPlayer[];
  playersB: PresetPlayer[];
  /** Defaults to 'team'. */
  mode?: TradeMode;
  /** Free-agent mode: free agents already picked (matched by name). */
  freeAgents?: PresetPlayer[];
}

/** A full two-team trade to open the analyzer on ("Preview in Trade Analyzer"). */
export interface TradePreset extends TradeStart {
  teamA: Team;
  teamB: Team;
}

interface UseTradeStateReturn {
  teamA: Team | null;
  teamB: Team | null;
  selectedPlayersA: Player[];
  selectedPlayersB: Player[];
  selectedFreeAgents: Player[];
  viewMode: 'totals' | 'averages';
  tradeMode: TradeMode;
  setViewMode: (mode: 'totals' | 'averages') => void;
  setTradeMode: (mode: TradeMode) => void;

  handleTeamAChange: (team: Team | null) => void;
  handlePlayerASelect: (player: Player, destinationTeamId?: number) => void;
  handlePlayerARemove: (player: Player) => void;

  handleTeamBChange: (team: Team | null) => void;
  handlePlayerBSelect: (player: Player, destinationTeamId?: number) => void;
  handlePlayerBRemove: (player: Player) => void;

  handleFreeAgentSelect: (player: Player) => void;
  handleFreeAgentRemove: (player: Player) => void;

  /** Teams past A and B. Empty for a two-team trade. */
  extraTeams: Team[];
  extraPlayers: Record<number, Player[]>;
  /** Where each selected player goes once a third team is in the deal. */
  destinations: Record<string, number>;
  addExtraTeam: (team: Team) => void;
  removeExtraTeam: (teamId: number) => void;
  replaceExtraTeam: (fromId: number, team: Team) => void;
  /** `destinationTeamId` is required once three teams are in the deal. */
  selectPlayerForTeam: (teamId: number, player: Player, destinationTeamId?: number) => void;
  removePlayerForTeam: (teamId: number, player: Player) => void;
  setDestination: (fromTeamId: number, player: Player, toTeamId: number) => void;
}

export const useTradeState = (preset?: TradeStart | null): UseTradeStateReturn => {
  const [teamA, setTeamA] = useState<Team | null>(preset?.teamA ?? null);
  const [teamB, setTeamB] = useState<Team | null>(preset?.teamB ?? null);
  // Stand-ins until the rosters load; the page resolves them to full players.
  const [selectedPlayersA, setSelectedPlayersA] = useState<Player[]>((preset?.playersA ?? []) as Player[]);
  const [selectedPlayersB, setSelectedPlayersB] = useState<Player[]>((preset?.playersB ?? []) as Player[]);
  const [selectedFreeAgents, setSelectedFreeAgents] = useState<Player[]>((preset?.freeAgents ?? []) as Player[]);
  const [extraTeams, setExtraTeams] = useState<Team[]>([]);
  const [extraPlayers, setExtraPlayers] = useState<Record<number, Player[]>>({});
  const [destinations, setDestinations] = useState<Record<string, number>>({});
  const [viewMode, setViewMode] = useState<'totals' | 'averages'>('averages');
  const [tradeMode, setTradeMode] = useState<TradeMode>(preset?.mode ?? 'team');

  const snapshot = useCallback((): MultiDeal => ({
    teamA, teamB, playersA: selectedPlayersA, playersB: selectedPlayersB, extraTeams, extraPlayers, destinations,
  }), [teamA, teamB, selectedPlayersA, selectedPlayersB, extraTeams, extraPlayers, destinations]);

  const apply = useCallback((next: MultiDeal) => {
    setSelectedPlayersA(next.playersA);
    setSelectedPlayersB(next.playersB);
    setExtraTeams(next.extraTeams);
    setExtraPlayers(next.extraPlayers);
    setDestinations(next.destinations);
  }, []);

  const dropRoutesFor = (teamId: number) => {
    setDestinations(prev => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (key.startsWith(`${teamId}:`) || next[key] === teamId) delete next[key];
      }
      return next;
    });
  };

  const handleTeamAChange = useCallback((team: Team | null) => {
    if (teamA) dropRoutesFor(teamA.team_id);
    setTeamA(team);
    setSelectedPlayersA([]);
  }, [teamA]);

  const handlePlayerASelect = useCallback((player: Player, destinationTeamId?: number) => {
    if (!teamA) return;
    apply(selectPlayer(snapshot(), teamA.team_id, player, destinationTeamId));
  }, [apply, snapshot, teamA]);

  const handlePlayerARemove = useCallback((player: Player) => {
    if (!teamA) {
      setSelectedPlayersA(prev => prev.filter(p => p.player_name !== player.player_name));
      return;
    }
    apply(removeSelectedPlayer(snapshot(), teamA.team_id, player));
  }, [apply, snapshot, teamA]);

  const handleTeamBChange = useCallback((team: Team | null) => {
    if (teamB) dropRoutesFor(teamB.team_id);
    setTeamB(team);
    setSelectedPlayersB([]);
  }, [teamB]);

  const handlePlayerBSelect = useCallback((player: Player, destinationTeamId?: number) => {
    if (!teamB) return;
    apply(selectPlayer(snapshot(), teamB.team_id, player, destinationTeamId));
  }, [apply, snapshot, teamB]);

  const handlePlayerBRemove = useCallback((player: Player) => {
    if (!teamB) {
      setSelectedPlayersB(prev => prev.filter(p => p.player_name !== player.player_name));
      return;
    }
    apply(removeSelectedPlayer(snapshot(), teamB.team_id, player));
  }, [apply, snapshot, teamB]);

  const handleFreeAgentSelect = useCallback((player: Player) => {
    setSelectedFreeAgents(prev => {
      if (!prev.some(p => p.player_name === player.player_name)) {
        return [...prev, player];
      }
      return prev;
    });
  }, []);

  const handleFreeAgentRemove = useCallback((player: Player) => {
    setSelectedFreeAgents(prev => prev.filter(p => p.player_name !== player.player_name));
  }, []);

  const handleTradeModeChange = useCallback((mode: TradeMode) => {
    setTradeMode(mode);
    setTeamB(null);
    setSelectedPlayersB([]);
    setSelectedFreeAgents([]);
    setExtraTeams([]);
    setExtraPlayers({});
    setDestinations({});
  }, []);

  const handleAddExtraTeam = useCallback((team: Team) => {
    apply(addExtraTeam(snapshot(), team));
  }, [apply, snapshot]);

  const handleRemoveExtraTeam = useCallback((teamId: number) => {
    apply(removeExtraTeam(snapshot(), teamId));
  }, [apply, snapshot]);

  const handleReplaceExtraTeam = useCallback((fromId: number, team: Team) => {
    apply(replaceExtraTeam(snapshot(), fromId, team));
  }, [apply, snapshot]);

  const handleSelectForTeam = useCallback((teamId: number, player: Player, destinationTeamId?: number) => {
    apply(selectPlayer(snapshot(), teamId, player, destinationTeamId));
  }, [apply, snapshot]);

  const handleRemoveForTeam = useCallback((teamId: number, player: Player) => {
    apply(removeSelectedPlayer(snapshot(), teamId, player));
  }, [apply, snapshot]);

  const handleSetDestination = useCallback((fromTeamId: number, player: Player, toTeamId: number) => {
    apply(setPlayerDestination(snapshot(), fromTeamId, player, toTeamId));
  }, [apply, snapshot]);

  return {
    teamA,
    teamB,
    selectedPlayersA,
    selectedPlayersB,
    selectedFreeAgents,
    viewMode,
    tradeMode,
    setViewMode,
    setTradeMode: handleTradeModeChange,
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
    addExtraTeam: handleAddExtraTeam,
    removeExtraTeam: handleRemoveExtraTeam,
    replaceExtraTeam: handleReplaceExtraTeam,
    selectPlayerForTeam: handleSelectForTeam,
    removePlayerForTeam: handleRemoveForTeam,
    setDestination: handleSetDestination,
  };
};