import React from 'react';
import type { Player, Team } from '../../../types/api';
import type { PlayerValueLookup } from '../utils/playerValues';
import { PlayerDropdown } from './PlayerDropdown';
import { TeamRankingsBar } from './TeamRankingsBar';
import LoadingSpinner from '../../../components/LoadingSpinner';
import ErrorMessage from '../../../components/ErrorMessage';
import { getErrorMessage } from '../../../utils/errorMessage';
import { fantasyTeamOptionLabel, leadWithMyTeam } from '../../../myTeam/display';
import { useMyTeam } from '../../../context/MyTeamContext';
import { Card, Heading, Button, Select } from '../../../ui'

interface TeamTradeSectionProps {
  title: string;
  teams: Team[];
  selectedTeam: Team | null;
  onTeamChange: (team: Team | null) => void;
  players: Player[];
  selectedPlayers: Player[];
  onPlayerSelect: (player: Player, destinationTeamId?: number) => void;
  onPlayerRemove: (player: Player) => void;
  isLoadingTeams: boolean;
  isLoadingPlayers: boolean;
  teamsError: unknown;
  playersError: unknown;
  viewMode: 'totals' | 'averages';
  playerValue?: PlayerValueLookup;
  categoryRanks?: Record<string, number>;
  /** The time period the ranks cover, e.g. "Last 7 days". */
  periodLabel?: string;
  pendingKeys?: ReadonlySet<string>;
  /** Other teams, when the deal has three or more. */
  sendToTeams?: Team[];
  /** Extra teams are already chosen. Hide the team menu and offer remove. */
  locked?: boolean;
  onRemoveTeam?: () => void;
}

export const TeamTradeSection: React.FC<TeamTradeSectionProps> = ({
  title,
  teams,
  selectedTeam,
  onTeamChange,
  players,
  selectedPlayers,
  onPlayerSelect,
  isLoadingTeams,
  isLoadingPlayers,
  teamsError,
  playersError,
  viewMode,
  categoryRanks,
  periodLabel,
  pendingKeys,
  sendToTeams,
  onRemoveTeam,
}) => {
  const { myTeamId, isMyTeam } = useMyTeam();

  return (
    <Card look="raised" className="p-3">
      <div className="flex items-center justify-between mb-3">
        <Heading size="card">{title}</Heading>
        <div className="flex items-center gap-3 text-sm text-muted">
          {selectedTeam && <span>{players.length} players available</span>}
          {onRemoveTeam && (
            <Button variant="link" onClick={onRemoveTeam} className="text-bad">
              Remove team
            </Button>
          )}
        </div>
      </div>
      
      {/* Team Selection */}
      <div className="mb-3">
        <label className="block text-xs font-medium text-ink-3 mb-1">
          Select Team
        </label>
        {isLoadingTeams ? (
          <LoadingSpinner />
        ) : teamsError ? (
          <ErrorMessage message={getErrorMessage(teamsError, 'Failed to load teams')} />
        ) : (
          <Select
            aria-label={`${title}: select team`}
            value={selectedTeam?.team_id ?? ''}
            onChange={(e) => onTeamChange(teams.find(team => team.team_id === parseInt(e.target.value)) || null)}
            className="rounded-lg py-2 w-full"
          >
            <option value="">Choose a team...</option>
            {leadWithMyTeam(teams, myTeamId).map((team) => (
              <option key={team.team_id} value={team.team_id}>
                {fantasyTeamOptionLabel(team.team_name, isMyTeam(team.team_id))}
              </option>
            ))}
          </Select>
        )}
      </div>

      {/* Team Rankings Bar */}
      {selectedTeam && categoryRanks && (
        <div>
          <h3 className="text-xs font-medium text-ink-3 mb-1">
            Team Category Rankings{periodLabel ? ` · ${periodLabel}` : ''}
          </h3>
          <TeamRankingsBar categoryRanks={categoryRanks} />
        </div>
      )}

      {/* Available Players */}
      {selectedTeam && (
        <div className="mb-3">
          <Heading as="h3" size="small" className="font-semibold text-ink-2 mb-2">
            Add Players
          </Heading>
          {isLoadingPlayers ? (
            <LoadingSpinner />
          ) : playersError ? (
            <ErrorMessage message={getErrorMessage(playersError, 'Failed to load players')} />
          ) : (
            <PlayerDropdown
              players={players}
              selectedPlayers={selectedPlayers}
              onPlayerSelect={onPlayerSelect}
              viewMode={viewMode}
              pendingKeys={pendingKeys}
              sendToTeams={sendToTeams}
            />
          )}
        </div>
      )}

      {/* Empty State */}
      {!selectedTeam && (
        <div className="text-center py-12 text-muted">
          <div className="text-4xl mb-4">🏀</div>
          <p className="text-lg font-medium">Select a team to view available players</p>
        </div>
      )}
    </Card>
  );
};