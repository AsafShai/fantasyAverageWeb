import React from 'react';
import { STAT_COLUMNS } from '../utils/statColumns';
import { StatHeads } from './StatHeads';
import type { Player, PlayerStatKey } from '../../../types/api';
import { CollapsibleTable } from '../../../components/CollapsibleTable';
import { formatStatValue } from '../utils/tradeHelpers';
import type { PlayerGroup } from '../utils/tradeHelpers';
import { Table } from '../../../ui'

interface PlayerStatsTableProps {
  playerGroups: PlayerGroup[];
  viewMode: 'totals' | 'averages';
}

export const PlayerStatsTable: React.FC<PlayerStatsTableProps> = ({
  playerGroups,
  viewMode,
}) => {
  const formatPlayerStat = (player: Player, statKey: string, isPercentage: boolean = false, isGamesPlayed: boolean = false) => {
    const value = player.stats?.[statKey as PlayerStatKey] || 0;
    const gamesPlayed = player.stats?.gp || 1;
    return formatStatValue(value, gamesPlayed, viewMode, isPercentage, isGamesPlayed);
  };

  const getPlayerCount = () => {
    return playerGroups.reduce((total, group) => total + group.players.length, 0);
  };

  return (
    <CollapsibleTable
      title="Player Statistics"
      collapsedLabel={`View detailed stats for ${getPlayerCount()} players`}
      defaultExpanded={false}
    >
      <Table head="plain" tall>
        <thead>
          <tr>
            <th scope="col" className="text-ink border-b">Team</th>
            <th scope="col" className="text-ink border-b">Player</th>
            <th scope="col" className="text-ink border-b">Pos</th>
            <th scope="col" className="text-ink border-b">NBA</th>
            <StatHeads />
          </tr>
        </thead>
        <tbody>
          {playerGroups.map((group, groupIndex) => (
            <React.Fragment key={`group-${groupIndex}`}>
              {group.players.map((player, playerIndex) => (
                <tr
                  key={`${groupIndex}-${playerIndex}`}
                  className={`
                    ${groupIndex % 2 === 0 ? 'bg-sunken' : 'bg-tint-amber'}
                    hover:bg-opacity-75 transition-colors
                  `}
                >
                  <td className="font-medium text-ink border-b border-line">
                    {playerIndex === 0 && (
                      <span className={`text-sm ${groupIndex % 2 === 0 ? 'text-ink-3' : 'text-warning-strong'}`}>
                        {group.team.team_name}
                      </span>
                    )}
                  </td>
                  <td className="font-medium text-ink border-b border-line">
                    {player.player_name}
                  </td>
                  <td className="text-ink-4 border-b border-line">
                    {player.positions?.join(', ') || 'N/A'}
                  </td>
                  <td className="text-ink-4 border-b border-line">
                    {player.pro_team}
                  </td>
                  {STAT_COLUMNS.map((col) => (
                    <td
                      key={col.key}
                      className={`text-center text-ink-3 border-b border-line ${
                        !col.mobile ? 'hidden sm:table-cell' : ''
                      }`}
                    >
                      {formatPlayerStat(player, col.key, col.isPercentage || false, col.isGamesPlayed || false)}
                    </td>
                  ))}
                </tr>
              ))}
            </React.Fragment>
          ))}
        </tbody>
      </Table>
    </CollapsibleTable>
  );
};
