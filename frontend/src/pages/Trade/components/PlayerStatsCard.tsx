import React from 'react';
import type { Player, PlayerStats } from '../../../types/api';
import { calculatePlayerAverages, formatStatValue, getStatColor } from '../utils/tradeCalculations';
import type { PlayerValue } from '../utils/playerValues';
import { rankTone, signedZ } from '../../../components/activity/stintValue';
import { PlayerHeadshot } from '../../../components/PlayerHeadshot';
import { Card, Heading, Checkbox } from '../../../ui'

interface PlayerStatsCardProps {
  player: Player;
  isSelected: boolean;
  onSelect: () => void;
  onRemove: () => void;
  showStats?: boolean;
  viewMode?: 'totals' | 'averages';
  /** Rank and z-score among every player over the same dates. */
  value?: PlayerValue;
}

interface StatsItemData {
  label: string;
  value: number;
  icon: string;
  isPercentage?: boolean;
  field: keyof PlayerStats;
}

type StatItemProps = StatsItemData & { viewMode: 'totals' | 'averages' }

const StatItem: React.FC<StatItemProps> = ({ 
  label, 
  value, 
  icon,
  isPercentage = false,
  viewMode = 'totals',
  field,
}) => (
  <div className="flex flex-col items-center p-1 bg-sunken rounded text-center">
    <div className="flex items-center space-x-0.5 mb-0.5">
      <span className="text-xs">{icon}</span>
      <span className="text-xs font-medium text-ink-4">{label}</span>
    </div>
    <span className={`text-xs font-bold ${getStatColor(value, isPercentage)}`}>
      {field !== 'gp' ? formatStatValue(value, isPercentage, viewMode) : value}
    </span>
  </div>
);

export const PlayerValueChips: React.FC<{ value: PlayerValue }> = ({ value }) => (
  <span
    className="flex items-center gap-1"
    title={`Rank ${value.rank} of ${value.of} players over these dates, Z-score ${signedZ(value.z)} (per game, as on Player Rankings)`}
  >
    <span className={`rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums ${rankTone(value.rank)}`}>#{value.rank}</span>
    <span className="rounded bg-sunken-2 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-ink-3">Z {signedZ(value.z)}</span>
  </span>
);

export const PlayerStatsCard: React.FC<PlayerStatsCardProps> = ({
  player,
  isSelected,
  onSelect,
  onRemove,
  showStats = false,
  viewMode = 'totals',
  value,
}) => {
  const displayStats = viewMode === 'averages' 
    ? calculatePlayerAverages(player.stats)
    : player.stats;

  const statsItemsData: StatsItemData[] = [
    { label: "Min", value: displayStats.minutes, icon: "⏱️", field: "minutes" },
    { label: "FGM", value: displayStats.fgm, icon: "🎯", field: "fgm" },
    { label: "FGA", value: displayStats.fga, icon: "🏹", field: "fga" },
    { label: "FG%", value: displayStats.fg_percentage, icon: "📈", isPercentage: true, field: "fg_percentage" },
    { label: "FTM", value: displayStats.ftm, icon: "🆓", field: "ftm" },
    { label: "FTA", value: displayStats.fta, icon: "🎯", field: "fta" },
    { label: "FT%", value: displayStats.ft_percentage, icon: "📊", isPercentage: true, field: "ft_percentage" },
    { label: "3PM", value: displayStats.three_pm, icon: "🎯", field: "three_pm" },
    { label: "REB", value: displayStats.reb, icon: "🏀", field: "reb" },
    { label: "AST", value: displayStats.ast, icon: "🤝", field: "ast" },
    { label: "STL", value: displayStats.stl, icon: "🥷", field: "stl" },
    { label: "BLK", value: displayStats.blk, icon: "🛡️", field: "blk" },
    { label: "PTS", value: displayStats.pts, icon: "🏀", field: "pts" },
    { label: "GP", value: displayStats.gp, icon: "📅", field: "gp" }
  ]

  if (showStats) {
    return (
      <Card look="outlined" className="shadow-sm hover:shadow-md p-2">
        <div className="flex justify-between items-start mb-2">
          <div className="flex-1">
            <div className="flex items-center justify-between mb-1 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <PlayerHeadshot playerId={player.player_id} size={36} />
                <Heading as="h4" size="hero" className="text-base truncate">{player.player_name}</Heading>
              </div>
              <button
                type="button"
                aria-label={`Remove ${player.player_name}`}
                onClick={onRemove}
                className="text-danger hover:text-danger-strong hover:bg-tint-red p-1 rounded-full transition-colors"
                title="Remove player"
              >
                <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <div className="flex items-center space-x-2 mb-2">
              <div className="flex space-x-1">
                {player.positions.map((pos) => (
                  <span key={pos} className="bg-chip-blue text-on-chip-blue px-1 py-0.5 rounded text-xs font-medium">
                    {pos}
                  </span>
                ))}
              </div>
              <span className="text-xs text-muted">{player.pro_team}</span>
              <span className="text-xs text-faint">•</span>
              <span className="text-xs text-muted">{player.stats.gp} GP</span>
              {value && <PlayerValueChips value={value} />}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 2xl:grid-cols-14 gap-1">
          {statsItemsData.map((stat) => (
            <StatItem
              key={stat.label}
              label={stat.label}
              value={stat.value}
              icon={stat.icon}
              isPercentage={stat.isPercentage}
              viewMode={viewMode}
              field={stat.field}
            />
          ))}
        </div>
      </Card>
    );
  }

  return (
    <div className="flex items-center p-3 hover:bg-sunken rounded-lg transition-colors">
      <Checkbox
        aria-label={`Select ${player.player_name}`}
        checked={isSelected}
        onChange={onSelect}
        className="mr-3 h-4 w-4"
      />
      <div className="flex-1">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3 min-w-0">
            <PlayerHeadshot playerId={player.player_id} size={32} />
            <div className="min-w-0">
              <span className="font-medium text-ink">{player.player_name}</span>
              <div className="flex items-center space-x-2 mt-1">
                <div className="flex space-x-1">
                  {player.positions.map((pos) => (
                    <span key={pos} className="bg-sunken-2 text-ink-3 px-2 py-0.5 rounded text-xs">
                      {pos}
                    </span>
                  ))}
                </div>
                <span className="text-xs text-muted">{player.pro_team}</span>
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm font-medium text-ink">
              {formatStatValue(displayStats.pts, false, viewMode)} PTS
            </div>
            <div className="text-xs text-muted">
              {formatStatValue(displayStats.reb, false, viewMode)} REB • {formatStatValue(displayStats.ast, false, viewMode)} AST
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};