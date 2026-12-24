import React from 'react';
import { Toggle, Tray } from '../../../ui'

export type TradeMode = 'team' | 'freeAgent';

interface TradeModeToggleProps {
  mode: TradeMode;
  onToggle: (mode: TradeMode) => void;
}

export const TradeModeToggle: React.FC<TradeModeToggleProps> = ({ mode, onToggle }) => {
  return (
    <div className="flex items-center justify-center mb-3">
      <Tray className="p-1.5 flex">
        <Toggle
          on={mode === 'team'}
          look="tray"
          onClick={() => onToggle('team')}
          className={`px-6 py-2.5 text-base font-semibold ${mode === 'team' ? 'text-accent' : 'text-ink-4'}`}
        >
          🔄 Team vs Team
        </Toggle>
        <Toggle
          on={mode === 'freeAgent'}
          look="tray"
          onClick={() => onToggle('freeAgent')}
          className={`px-6 py-2.5 text-base font-semibold ${mode === 'freeAgent' ? 'text-accent' : 'text-ink-4'}`}
        >
          🆓 Team vs Free Agents
        </Toggle>
      </Tray>
    </div>
  );
};
