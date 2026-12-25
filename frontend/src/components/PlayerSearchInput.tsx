import React, { useState, useRef } from 'react';
import type { Player } from '../types/api';
import { useDebounce } from '../hooks/useDebounce';
import { PlayerHeadshot } from './PlayerHeadshot';
import { arrowKeys, Button, TextInput, useAnnounce, useClickAway } from '../ui'

// The Add buttons are the rows' controls; the rest of a row is for the mouse.
const LIST_KEYS = arrowKeys({ items: '[data-pick]' })

interface PlayerSearchInputProps {
  players: Player[];
  onPlayerSelect: (player: Player) => void;
  selectedPlayers: Player[];
  viewMode: 'totals' | 'averages';
  placeholder?: string;
}

export const PlayerSearchInput: React.FC<PlayerSearchInputProps> = ({
  players,
  onPlayerSelect,
  selectedPlayers,
  viewMode,
  placeholder = 'Search players...',
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const debouncedSearch = useDebounce(searchTerm, 300);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useClickAway(wrapperRef, () => setIsOpen(false), { open: isOpen });

  const availablePlayers = players.filter(
    player => !selectedPlayers.some(selected => selected.player_name === player.player_name)
  );

  const filteredPlayers = React.useMemo(() => {
    if (!debouncedSearch || debouncedSearch.length < 2) return [];

    const search = debouncedSearch.toLowerCase();
    return availablePlayers
      .filter(p =>
        p.player_name.toLowerCase().includes(search) ||
        p.pro_team.toLowerCase().includes(search) ||
        p.positions.some(pos => pos.toLowerCase().includes(search))
      )
      .slice(0, 20);
  }, [debouncedSearch, availablePlayers]);

  useAnnounce(isOpen && debouncedSearch.length >= 2 && filteredPlayers.length > 0
    ? `${filteredPlayers.length} ${filteredPlayers.length === 1 ? 'player' : 'players'} found`
    : null)

  const formatStat = (value: number, gp: number) => {
    if (viewMode === 'averages') {
      return gp > 0 ? (value / gp).toFixed(1) : '0.0';
    }
    return value.toFixed(1);
  };

  const handleSelectPlayer = (player: Player) => {
    onPlayerSelect(player);
    setSearchTerm('');
    setIsOpen(false);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchTerm(e.target.value);
    setIsOpen(true);
  };

  const handleInputFocus = () => {
    if (searchTerm.length >= 2) {
      setIsOpen(true);
    }
  };

  return (
    <div ref={wrapperRef} onKeyDown={LIST_KEYS} className={`relative w-full ${isOpen ? 'z-40' : ''}`}>
      <div className="relative">
        <TextInput
          type="text"
          value={searchTerm}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          aria-label={placeholder.replace(/[.…]+$/, '')}
          placeholder={placeholder}
          className="rounded-lg py-2 w-full pl-9"
        />
        <div aria-hidden="true" className="absolute left-3 top-1/2 transform -translate-y-1/2 text-faint">
          🔍
        </div>
      </div>

      {isOpen && filteredPlayers.length > 0 && (
        <div className="absolute z-40 w-full mt-1 bg-surface border border-line-strong rounded-lg shadow-lg max-h-96 overflow-y-auto">
          {filteredPlayers.map((player) => (
            <div
              key={player.player_name}
              className="p-3 hover:bg-row-blue cursor-pointer border-b border-line-soft last:border-b-0"
              onClick={() => handleSelectPlayer(player)}
            >
              <div className="flex items-center gap-2">
                <PlayerHeadshot playerId={player.player_id} size={32} />
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-ink text-sm">
                    {player.player_name}
                    <span className="ml-2 text-xs text-muted">
                      ({player.positions.join('/')})
                    </span>
                  </div>
                  <div className="text-xs text-ink-4 mt-1">
                    {player.pro_team} • {formatStat(player.stats.pts, player.stats.gp)} PPG, {formatStat(player.stats.reb, player.stats.gp)} RPG, {formatStat(player.stats.ast, player.stats.gp)} APG
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="xs"
                  data-pick
                  aria-label={`Add ${player.player_name}`}
                  className="font-normal ml-2"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectPlayer(player);
                  }}
                >
                  + Add
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {isOpen && debouncedSearch.length >= 2 && filteredPlayers.length === 0 && (
        <div role="status" className="absolute z-40 w-full mt-1 bg-surface border border-line-strong rounded-lg shadow-lg p-4 text-center text-muted text-sm">
          No players found matching "{debouncedSearch}"
        </div>
      )}

      {searchTerm.length > 0 && searchTerm.length < 2 && (
        <div className="mt-1 text-xs text-muted">
          Type at least 2 characters to search
        </div>
      )}
    </div>
  );
};
