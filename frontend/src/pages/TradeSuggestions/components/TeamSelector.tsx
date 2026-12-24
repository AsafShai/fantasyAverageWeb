import React from 'react';
import { useGetTeamsListQuery } from '../../../store/api/fantasyApi';
import type { Team } from '../../../types/api';
import LoadingSpinner from '../../../components/LoadingSpinner';
import ErrorMessage from '../../../components/ErrorMessage';
import { Card, Select, Heading } from '../../../ui'

interface TeamSelectorProps {
  selectedTeam: Team | null;
  onTeamSelect: (team: Team | null) => void;
  disabled?: boolean;
}

export const TeamSelector: React.FC<TeamSelectorProps> = ({
  selectedTeam,
  onTeamSelect,
  disabled = false,
}) => {
  const { data: teams, isLoading, error } = useGetTeamsListQuery();

  const handleTeamChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const teamId = parseInt(e.target.value);
    const team = teams?.find(t => t.team_id === teamId) || null;
    onTeamSelect(team);
  };

  if (isLoading) {
    return (
      <Card look="raised" className="p-6">
        <div className="text-center">
          <LoadingSpinner />
          <p className="text-ink-4 mt-2">Loading teams...</p>
        </div>
      </Card>
    );
  }

  if (error) {
    return (
      <Card look="raised" className="p-6">
        <ErrorMessage message="Failed to load teams. Please try again." />
      </Card>
    );
  }

  return (
    <Card look="raised" className="p-6">
      <div className="text-center mb-4">
        <Heading size="card" className="font-semibold text-ink-2 mb-2">
          Select Your Team
        </Heading>
        <p className="text-sm text-ink-4">
          Choose the team you want to find trade suggestions for
        </p>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-ink-3 mb-2">
            Your Team
          </label>
          <Select
            value={selectedTeam?.team_id ?? ''}
            onChange={handleTeamChange}
            disabled={disabled}
            className="rounded-lg text-base w-full disabled:bg-sunken-2 p-3"
          >
            <option value="">Choose your team...</option>
            {teams?.map((team) => (
              <option key={team.team_id} value={team.team_id}>
                {team.team_name}
              </option>
            ))}
          </Select>
        </div>

        {selectedTeam && (
          <div className="bg-tint-blue border border-line-blue rounded-lg p-4">
            <div className="flex items-center">
              <div className="text-accent mr-2">✓</div>
              <div>
                <div className="font-medium text-title-blue">
                  {selectedTeam.team_name} Selected
                </div>
                <div className="text-sm text-accent-hover">
                  Ready to analyze trade opportunities
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
};