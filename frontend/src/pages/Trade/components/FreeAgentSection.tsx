import React from 'react';
import type { Player } from '../../../types/api';
import type { PlayerValueLookup } from '../utils/playerValues';
import { PlayerSearchInput } from '../../../components/PlayerSearchInput';
import LoadingSpinner from '../../../components/LoadingSpinner';
import ErrorMessage from '../../../components/ErrorMessage';
import { getErrorMessage } from '../../../utils/errorMessage';
import { Card, Heading } from '../../../ui'

interface FreeAgentSectionProps {
  players: Player[];
  selectedPlayers: Player[];
  onPlayerSelect: (player: Player) => void;
  onPlayerRemove: (player: Player) => void;
  isLoading: boolean;
  error: unknown;
  viewMode: 'totals' | 'averages';
  playerValue?: PlayerValueLookup;
}

export const FreeAgentSection: React.FC<FreeAgentSectionProps> = ({
  players,
  selectedPlayers,
  onPlayerSelect,
  isLoading,
  error,
  viewMode,
}) => {
  const freeAgentCount = players.length;

  return (
    <Card look="raised" className="p-3">
      <div className="flex items-center justify-between mb-3">
        <Heading size="card">Free Agent Pool</Heading>
        {!isLoading && !error && (
          <div className="text-sm text-muted">
            {freeAgentCount} free agents available
          </div>
        )}
      </div>

      <div className="mb-3">
        <label className="block text-xs font-medium text-ink-3 mb-1">
          Search Free Agents & Waivers
        </label>
        {isLoading ? (
          <LoadingSpinner />
        ) : error ? (
          <ErrorMessage message={getErrorMessage(error, 'Failed to load free agents')} />
        ) : (
          <PlayerSearchInput
            players={players}
            onPlayerSelect={onPlayerSelect}
            selectedPlayers={selectedPlayers}
            viewMode={viewMode}
            placeholder="Type player name, team, or position..."
          />
        )}
      </div>

      {!isLoading && !error && selectedPlayers.length === 0 && (
        <div className="text-center py-12 text-muted">
          <div className="text-4xl mb-4">🔍</div>
          <p className="text-lg font-medium">Search for free agents</p>
          <p className="text-sm mt-1">Type at least 2 characters to see results</p>
        </div>
      )}
    </Card>
  );
};
