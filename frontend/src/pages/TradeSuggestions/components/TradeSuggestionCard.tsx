import React, { useMemo } from 'react';
import type { Team, TradeSuggestion } from '../../../types/api';
import { PlayerStatsTable } from './PlayerStatsTable';
import { TeamComparisonTable } from './TeamComparisonTable';
import { groupPlayersByTeam } from '../utils/tradeHelpers';
import { Card, Heading } from '../../../ui'

interface TradeSuggestionCardProps {
  suggestion: TradeSuggestion;
  userTeam: Team;
  index: number;
  viewMode: 'totals' | 'averages';
}

export const TradeSuggestionCard: React.FC<TradeSuggestionCardProps> = ({
  suggestion,
  userTeam,
  index,
  viewMode,
}) => {

  const { opponent_team, players_to_give, players_to_receive, reasoning } = suggestion;

  const playerGroups = useMemo(() => {
    const { givingGroup, receivingGroup } = groupPlayersByTeam(
      players_to_give, 
      players_to_receive, 
      userTeam, 
      opponent_team
    );
    return [givingGroup, receivingGroup];
  }, [players_to_give, players_to_receive, userTeam, opponent_team]);

  return (
    <Card look="raised" className="p-6 hover:shadow-lg transition-shadow">
      <div className="flex items-center mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gradient-to-r from-brand-from to-brand-to rounded-full flex items-center justify-center text-white font-bold">
            {index}
          </div>
          <div>
            <Heading as="h3" size="card">
              Trade with {opponent_team.team_name}
            </Heading>
            <p className="text-sm text-ink-4">
              {players_to_give?.length || 0} for {players_to_receive?.length || 0} player trade
            </p>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6 mb-6">
        <div className="bg-sunken border border-line rounded-lg p-4">
          <div className="flex items-center mb-3">
            <span className="text-ink-4 mr-2">📤</span>
            <h4 className="font-semibold text-ink">
              You Give ({userTeam.team_name})
            </h4>
          </div>
          <div className="space-y-2">
            {players_to_give && players_to_give.length > 0 ? (
              players_to_give.map((player, idx) => (
                <div key={idx} className="bg-surface rounded-md p-3 border border-line-soft text-center">
                  <div className="font-medium text-ink">{player.player_name || 'Unknown Player'}</div>
                  <div className="text-sm text-ink-4">
                    {player.positions?.join(', ') || 'N/A'} • {player.pro_team || 'N/A'}
                  </div>
                </div>
              ))
            ) : (
              <div className="bg-surface rounded-md p-3 border border-line-soft text-center">
                <div className="text-caution font-medium mb-1">⚠️ Missing Player Data</div>
                <div className="text-sm text-muted">
                  Players to give could not be loaded. This might be due to a data sync issue.
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="bg-tint-amber border border-line-amber rounded-lg p-4">
          <div className="flex items-center mb-3">
            <span className="text-caution mr-2">📥</span>
            <h4 className="font-semibold text-title-amber">
              You Receive ({opponent_team.team_name})
            </h4>
          </div>
          <div className="space-y-2">
            {players_to_receive && players_to_receive.length > 0 ? (
              players_to_receive.map((player, idx) => (
                <div key={idx} className="bg-surface rounded-md p-3 border border-line-amber text-center">
                  <div className="font-medium text-ink">{player.player_name || 'Unknown Player'}</div>
                  <div className="text-sm text-ink-4">
                    {player.positions?.join(', ') || 'N/A'} • {player.pro_team || 'N/A'}
                  </div>
                </div>
              ))
            ) : (
              <div className="bg-surface rounded-md p-3 border border-line-amber text-center">
                <div className="text-caution font-medium mb-1">⚠️ Missing Player Data</div>
                <div className="text-sm text-muted">
                  Players to receive could not be loaded. This might be due to a data sync issue.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="bg-tint-blue border border-line-blue rounded-lg p-4 mb-4">
        <div className="flex items-start space-x-2">
          <span className="text-accent text-lg">💡</span>
          <div>
            <h5 className="font-medium text-accent-hover mb-1">AI Trade Analysis</h5>
            <p className="text-sm text-on-chip-blue leading-relaxed">
              {reasoning}
            </p>
          </div>
        </div>
      </div>

      <div className="border-t pt-6 space-y-6">
        <PlayerStatsTable
          playerGroups={playerGroups}
          viewMode={viewMode}
        />
        <TeamComparisonTable
          playerGroups={playerGroups}
          viewMode={viewMode}
        />
        
      </div>
    </Card>
  );
};