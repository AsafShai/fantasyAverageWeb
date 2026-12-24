import React, { useMemo } from 'react';
import type { Player } from '../../../types/api';
import { Heading } from '../../../ui'

interface TradeImpactStatsProps {
  playersToGive: Player[];
  playersToReceive: Player[];
  viewMode: 'totals' | 'averages';
}

export const TradeImpactStats: React.FC<TradeImpactStatsProps> = ({
  playersToGive,
  playersToReceive,
  viewMode,
}) => {
  const calculateTotalStats = useMemo(() => {
    return (players: Player[]) => {
      if (!players || players.length === 0) {
        return {
          pts: 0,
          reb: 0,
          ast: 0,
          stl: 0,
          blk: 0,
          three_pm: 0,
          gp: 0,
        };
      }
      
      return players.reduce(
        (totals, player) => ({
          pts: (totals.pts || 0) + (player.stats?.pts || 0),
          reb: (totals.reb || 0) + (player.stats?.reb || 0),
          ast: (totals.ast || 0) + (player.stats?.ast || 0),
          stl: (totals.stl || 0) + (player.stats?.stl || 0),
          blk: (totals.blk || 0) + (player.stats?.blk || 0),
          three_pm: (totals.three_pm || 0) + (player.stats?.three_pm || 0),
          gp: (totals.gp || 0) + (player.stats?.gp || 0),
        }),
        {} as Record<string, number>
      );
    };
  }, []);

  const getDisplayValue = (value: number, totalGames: number) => {
    if (viewMode === 'averages' && totalGames > 0) {
      return (value / totalGames).toFixed(4);
    }
    return Math.round(value).toString();
  };

  const givingStats = useMemo(() => calculateTotalStats(playersToGive), [calculateTotalStats, playersToGive]);
  const receivingStats = useMemo(() => calculateTotalStats(playersToReceive), [calculateTotalStats, playersToReceive]);

  const statCategories = [
    { key: 'three_pm', label: '3-Pointers', suffix: '' },
    { key: 'reb', label: 'Rebounds', suffix: '' },
    { key: 'ast', label: 'Assists', suffix: '' },
    { key: 'stl', label: 'Steals', suffix: '' },
    { key: 'blk', label: 'Blocks', suffix: '' },
    { key: 'pts', label: 'Points', suffix: '' },
  ];

  const getImpactColor = (diff: number) => {
    if (Math.abs(diff) < 0.5) return 'text-ink-4';
    return diff > 0 ? 'text-success' : 'text-danger';
  };

  const getImpactIcon = (diff: number) => {
    if (Math.abs(diff) < 0.5) return '→';
    return diff > 0 ? '↗️' : '↘️';
  };

  return (
    <div>
      <Heading as="h4" size="card" className="font-semibold mb-4 flex items-center">
        <span className="mr-2">📈</span>
        Statistical Impact Analysis
      </Heading>

      <div className="bg-sunken rounded-lg p-4">
        <div className="grid gap-3">
          {statCategories.map((category) => {
            const giving = givingStats[category.key] || 0;
            const receiving = receivingStats[category.key] || 0;
            
            const givingDisplay = parseFloat(getDisplayValue(giving, givingStats.gp || 1));
            const receivingDisplay = parseFloat(getDisplayValue(receiving, receivingStats.gp || 1));
            const difference = receivingDisplay - givingDisplay;

            return (
              <div
                key={category.key}
                className="flex items-center justify-between py-2 px-3 bg-surface rounded-md"
              >
                <div className="flex-1">
                  <span className="font-medium text-ink-3">{category.label}</span>
                </div>
                
                <div className="flex items-center space-x-6 text-sm">
                  <div className="text-center min-w-[60px]">
                    <div className="text-danger font-medium">
                      -{viewMode === 'averages' ? givingDisplay.toFixed(4) : Math.round(givingDisplay).toString()}{category.suffix}
                    </div>
                    <div className="text-xs text-muted">Giving</div>
                  </div>

                  <div className="text-faint">→</div>

                  <div className="text-center min-w-[60px]">
                    <div className="text-success font-medium">
                      +{viewMode === 'averages' ? receivingDisplay.toFixed(4) : Math.round(receivingDisplay).toString()}{category.suffix}
                    </div>
                    <div className="text-xs text-muted">Receiving</div>
                  </div>

                  <div className="text-center min-w-[80px]">
                    <div className={`font-semibold flex items-center justify-center space-x-1 ${getImpactColor(difference)}`}>
                      <span>{getImpactIcon(difference)}</span>
                      <span>
                        {difference > 0 ? '+' : ''}{viewMode === 'averages' ? difference.toFixed(4) : Math.round(difference).toString()}{category.suffix}
                      </span>
                    </div>
                    <div className="text-xs text-muted">Net Change</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 pt-4 border-t border-line">
          <div className="text-center">
            <h5 className="font-medium text-ink-2 mb-2">Trade Impact Summary</h5>
            <div className="flex justify-center space-x-6 text-sm">
              <div className="flex items-center space-x-1">
                <span className="w-3 h-3 bg-success-solid rounded-full"></span>
                <span className="text-ink-4">Positive Impact</span>
              </div>
              <div className="flex items-center space-x-1">
                <span className="w-3 h-3 bg-mark rounded-full"></span>
                <span className="text-ink-4">Neutral Impact</span>
              </div>
              <div className="flex items-center space-x-1">
                <span className="w-3 h-3 bg-danger-solid rounded-full"></span>
                <span className="text-ink-4">Negative Impact</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};