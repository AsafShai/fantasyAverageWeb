import React from 'react';
import { Toggle, Tray } from '../../../ui'

interface TradeStatsToggleProps {
  viewMode: 'totals' | 'averages';
  onToggle: (mode: 'totals' | 'averages') => void;
}

export const TradeStatsToggle: React.FC<TradeStatsToggleProps> = ({ viewMode, onToggle }) => {
  return (
    <div className="flex items-center justify-center mb-3">
      <Tray className="flex">
        <Toggle
          on={viewMode === 'totals'}
          look="tray"
          onClick={() => onToggle('totals')}
          className={`px-3 py-1 text-xs font-medium ${viewMode === 'totals' ? 'text-accent' : 'text-ink-4'}`}
        >
          📊 Total Stats
        </Toggle>
        <Toggle
          on={viewMode === 'averages'}
          look="tray"
          onClick={() => onToggle('averages')}
          className={`px-3 py-1 text-xs font-medium ${viewMode === 'averages' ? 'text-accent' : 'text-ink-4'}`}
        >
          📈 Per Game Averages
        </Toggle>
      </Tray>
    </div>
  );
};