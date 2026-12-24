import React, { useMemo } from 'react';
import { STAT_COLUMNS } from '../utils/statColumns';
import { StatHeads } from './StatHeads';
import { formatStatValue, getComparisonColor, getComparisonIcon } from '../utils/tradeHelpers';
import type { PlayerGroup } from '../utils/tradeHelpers';
import { aggregatePlayerStats, type AggregatedStats } from '../../Trade/utils/tradeCalculations';
import { CollapsibleTable } from '../../../components/CollapsibleTable';
import { Table } from '../../../ui'

interface TeamComparisonTableProps {
  playerGroups: PlayerGroup[];
  viewMode: 'totals' | 'averages';
}

export const TeamComparisonTable: React.FC<TeamComparisonTableProps> = ({
  playerGroups,
  viewMode,
}) => {
  const aggregatedStats = useMemo(() => {
    return playerGroups.map((group) => ({
      team: group.team,
      stats: aggregatePlayerStats(group.players),
    }));
  }, [playerGroups]);

  const formatTeamStat = (stats: AggregatedStats, statKey: keyof AggregatedStats, isPercentage: boolean = false, isGamesPlayed: boolean = false) => {
    const value = stats[statKey] || 0;
    const gamesPlayed = stats.gp || 1;
    
    if (isGamesPlayed) {
      return formatStatValue(value, gamesPlayed, viewMode, false, true);
    }
    
    if (isPercentage) {
      return formatStatValue(value, gamesPlayed, 'totals', true);
    }
    
    return formatStatValue(value, gamesPlayed, viewMode, false);
  };

  const getStatComparison = (value1: number, value2: number, isHigherBetter: boolean = true) => {
    if (value1 === value2) return 'neutral';
    if (isHigherBetter) {
      return value1 > value2 ? 'better' : 'worse';
    } else {
      return value1 < value2 ? 'better' : 'worse';
    }
  };

  const getStatComparisonClass = (comparison: 'better' | 'worse' | 'neutral') => {
    switch (comparison) {
      case 'better':
        return 'text-success-strong font-bold';
      case 'worse':
        return 'text-danger-strong font-bold';
      case 'neutral':
      default:
        return 'font-bold';
    }
  };

  const getStatValue = (stats: AggregatedStats, statKey: keyof AggregatedStats) => {
    const value = stats[statKey] || 0;
    const gamesPlayed = stats.gp
    
    if (viewMode === 'averages') {
      return gamesPlayed > 0 ? value / gamesPlayed : 0;
    }
    
    return value;
  };

  const calculateDifference = (receivingStats: AggregatedStats, givingStats: AggregatedStats, statKey: keyof AggregatedStats) => {
    const receivingValue = receivingStats[statKey] || 0;
    const givingValue = givingStats[statKey] || 0;
    
    // Special handling for GP - always use total values
    if (statKey === 'gp') {
      return receivingValue - givingValue;
    }
    
    if (viewMode === 'averages') {
      const receivingGP = receivingStats.gp;
      const givingGP = givingStats.gp;
      const receivingAvg = receivingGP === 0 ? 0 : receivingValue / receivingGP;
      const givingAvg = givingGP === 0 ? 0 : givingValue / givingGP;
      return receivingAvg - givingAvg;
    }
    
    return receivingValue - givingValue;
  };

  if (aggregatedStats.length !== 2) {
    return (
      <div className="border border-line rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-sunken">
          <h3 className="font-medium text-ink">Team vs Team Comparison</h3>
        </div>
        <div className="p-4 text-center text-muted">
          Unable to generate comparison with available data
        </div>
      </div>
    );
  }

  const [givingTeam, receivingTeam] = aggregatedStats;

  return (
    <CollapsibleTable
      title="Team vs Team Comparison"
      collapsedLabel="View statistical impact of the trade"
      defaultExpanded={true}
    >
      
      <Table head="plain" tall>
        <thead>
          <tr>
            <th scope="col" className="text-ink border-b">Team</th>
            <StatHeads />
          </tr>
        </thead>
        <tbody>
          <tr className="bg-sunken">
            <td className="font-medium text-ink-3 border-b border-line">
              Giving ({givingTeam.team.team_name})
            </td>
            {STAT_COLUMNS.map((col) => {
              const givingValue = getStatValue(givingTeam.stats, col.key);
              const receivingValue = getStatValue(receivingTeam.stats, col.key);
              const comparison = getStatComparison(givingValue, receivingValue, true);
              const comparisonClass = getStatComparisonClass(comparison);
              
              return (
                <td
                  key={col.key}
                  className={`text-center border-b border-line ${
                    !col.mobile ? 'hidden sm:table-cell' : ''
                  }`}
                >
                  <span className={comparisonClass}>
                    {formatTeamStat(givingTeam.stats, col.key, col.isPercentage || false, col.isGamesPlayed || false)}
                  </span>
                </td>
              );
            })}
          </tr>
          
          <tr className="bg-tint-amber">
            <td className="font-medium text-warning-strong border-b border-line">
              Receiving ({receivingTeam.team.team_name})
            </td>
            {STAT_COLUMNS.map((col) => {
              const givingValue = getStatValue(givingTeam.stats, col.key);
              const receivingValue = getStatValue(receivingTeam.stats, col.key);
              const comparison = getStatComparison(receivingValue, givingValue, true);
              const comparisonClass = getStatComparisonClass(comparison);
              
              return (
                <td
                  key={col.key}
                  className={`text-center border-b border-line ${
                    !col.mobile ? 'hidden sm:table-cell' : ''
                  }`}
                >
                  <span className={comparisonClass}>
                    {formatTeamStat(receivingTeam.stats, col.key, col.isPercentage || false, col.isGamesPlayed || false)}
                  </span>
                </td>
              );
            })}
          </tr>
          
          <tr className="bg-tint-blue">
            <td className="font-medium text-accent-hover border-b border-line">
              Net Impact
            </td>
            {STAT_COLUMNS.map((col) => {
              const difference = calculateDifference(receivingTeam.stats, givingTeam.stats, col.key);
              const color = getComparisonColor(difference);
              const icon = getComparisonIcon(difference);
              
              return (
                <td
                  key={col.key}
                  className={`text-center border-b border-line ${color} ${
                    !col.mobile ? 'hidden sm:table-cell' : ''
                  }`}
                >
                  <div className="flex items-center justify-center space-x-1">
                    <span>{icon}</span>
                    <span className="font-bold">
                      {difference > 0 ? '+' : ''}
                      {col.isGamesPlayed || false
                        ? Math.round(difference).toString()
                        : col.isPercentage || false 
                          ? difference.toFixed(4) + '%'
                          : viewMode === 'averages' 
                            ? difference.toFixed(4) 
                            : Math.round(difference).toString()
                      }
                    </span>
                  </div>
                </td>
              );
            })}
          </tr>
        </tbody>
      </Table>
      
      <div className="p-4 bg-sunken border-t">
        <div className="flex justify-center space-x-6 text-xs text-ink-4">
          <div className="flex items-center space-x-1">
            <span className="text-success">↗️</span>
            <span>Positive Impact</span>
          </div>
          <div className="flex items-center space-x-1">
            <span className="text-ink-4">→</span>
            <span>Neutral Impact</span>
          </div>
          <div className="flex items-center space-x-1">
            <span className="text-danger">↘️</span>
            <span>Negative Impact</span>
          </div>
        </div>
      </div>
    </CollapsibleTable>
  );
};
