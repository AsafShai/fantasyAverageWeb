import React, { useRef, useState } from 'react';
import type { Player, Team } from '../../../types/api';
import { PlayerHeadshot } from '../../../components/PlayerHeadshot';
import { formatStatValue } from '../utils/tradeCalculations';
import { isTradePending } from '../utils/pendingIncoming';
import { SendToDialog } from './SendToDialog';
import { arrowKeys, Button, SelectButton, useClickAway, useOpenFocus } from '../../../ui'

const LIST_KEYS = arrowKeys({ items: '[role="option"]' })

interface PlayerDropdownProps {
  players: Player[];
  selectedPlayers: Player[];
  onPlayerSelect: (player: Player, destinationTeamId?: number) => void;
  viewMode: 'totals' | 'averages';
  /** Players this team is about to receive. Their names carry "(trade pending)". */
  pendingKeys?: ReadonlySet<string>;
  /** Other teams in a 3+ deal. Choosing one is required before the player is added. */
  sendToTeams?: Team[];
}

export const PlayerDropdown: React.FC<PlayerDropdownProps> = ({
  players,
  selectedPlayers,
  onPlayerSelect,
  viewMode,
  pendingKeys,
  sendToTeams,
}) => {
  const [selectedPlayerId, setSelectedPlayerId] = useState('');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Player | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const availablePlayers = players.filter(
    player => !selectedPlayers.some(selected => selected.player_name === player.player_name)
  );
  const chosen = availablePlayers.find(player => player.player_name === selectedPlayerId);

  useClickAway(rootRef, () => setOpen(false), { open });
  useOpenFocus(listRef, open);

  const handleAddPlayer = () => {
    if (!chosen) return;
    if (sendToTeams && sendToTeams.length > 0) {
      setPending(chosen);
      return;
    }
    onPlayerSelect(chosen);
    setSelectedPlayerId('');
  };

  const statLine = (player: Player) => {
    const displayStats = viewMode === 'averages'
      ? player.stats.gp > 0 ? {
          pts: player.stats.pts / player.stats.gp,
          reb: player.stats.reb / player.stats.gp,
          ast: player.stats.ast / player.stats.gp,
        } : { pts: 0, reb: 0, ast: 0 }
      : player.stats;
    return `${formatStatValue(displayStats.pts, false, viewMode)} PTS, ${formatStatValue(displayStats.reb, false, viewMode)} REB, ${formatStatValue(displayStats.ast, false, viewMode)} AST`;
  };

  const playerName = (player: Player) =>
    isTradePending(player, pendingKeys) ? `${player.player_name} (trade pending)` : player.player_name;

  if (availablePlayers.length === 0) {
    return (
      <div className="text-center py-4 text-muted text-sm">
        All players have been selected
      </div>
    );
  }

  return (
    <div className="flex gap-2 items-center">
      <div ref={rootRef} className={`relative flex-1 min-w-0 ${open ? 'z-40' : ''}`}>
        <SelectButton
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen(isOpen => !isOpen)}
          className="w-full min-w-0 gap-2 p-2"
        >
          {chosen && <PlayerHeadshot playerId={chosen.player_id} size={28} />}
          <span className={`min-w-0 flex-1 truncate ${chosen ? 'text-ink' : 'text-muted'}`}>
            {chosen ? `${playerName(chosen)} (${chosen.positions.join('/')}) - ${statLine(chosen)}` : 'Select a player to add...'}
          </span>
          <span className="shrink-0 text-faint" aria-hidden="true">▾</span>
        </SelectButton>
        {open && (
          <ul
            ref={listRef}
            onKeyDown={LIST_KEYS}
            role="listbox"
            aria-label="Add Players"
            className="absolute z-40 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border border-line-strong bg-surface shadow-lg"
          >
            {availablePlayers.map(player => {
              const selected = player.player_name === selectedPlayerId;
              return (
                <li key={player.player_name} role="presentation">
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => { setSelectedPlayerId(player.player_name); setOpen(false); }}
                    className={`flex w-full items-center gap-2 px-2 py-1.5 text-left ${selected ? 'bg-tint-blue' : 'hover:bg-sunken'}`}
                  >
                    <PlayerHeadshot playerId={player.player_id} size={32} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">
                        {playerName(player)}
                        <span className="ml-1.5 font-normal text-xs text-muted">({player.positions.join('/')})</span>
                      </span>
                      <span className="block truncate text-xs text-muted">{statLine(player)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <Button
        variant="primary"
        size="md"
        onClick={handleAddPlayer}
        disabled={!chosen}
        className="rounded-lg px-3 flex-shrink-0 disabled:bg-track-3 disabled:opacity-100 whitespace-nowrap"
      >
        Add
      </Button>
      {pending && sendToTeams && sendToTeams.length > 0 && (
        <SendToDialog
          playerName={pending.player_name}
          teams={sendToTeams}
          onChoose={(teamId) => {
            onPlayerSelect(pending, teamId);
            setPending(null);
            setSelectedPlayerId('');
          }}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
};
