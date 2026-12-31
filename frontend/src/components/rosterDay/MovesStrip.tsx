import type { RosterDay } from '../../types/api'
import { moveNote, moveTime } from '../../utils/rosterDay'
import { ADDED_TEXT } from '../rosterDay.tones'

// ---------------------------------------------------------------------------
// Moves strip + table
// ---------------------------------------------------------------------------

export function MovesStrip({ day, highlight, onPick }: { day: RosterDay; highlight: number | null; onPick: (id: number) => void }) {
  const name = (player: { player_id: number; name: string; on_roster: boolean }, sign: string, tone: string) =>
    player.on_roster ? (
      <button
        key={`${sign}${player.player_id}`}
        type="button"
        className={`font-medium ${tone} hover:underline cursor-pointer ${highlight === player.player_id ? 'underline' : ''}`}
        title="Highlight in the table"
        onClick={() => onPick(player.player_id)}
      >
        {sign} {player.name}
      </button>
    ) : (
      <span key={`${sign}${player.player_id}`} className={`font-medium ${tone}`} title="Not on the roster at this day's lock">
        {sign} {player.name}
      </span>
    )
  // Still in the lineup this night, gone from the next one.
  const leaving = day.players.filter(player => player.dropped)
  return (
    // One line per move: time, who came in, who went out (and a note only for a
    // waiver claim, a trade, or a move made after the previous day's lock).
    <div className="mr-tm-moves" data-testid="roster-day-moves">
      <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-6">
        <span className="text-xs font-medium text-muted uppercase tracking-wider">Moves</span>
        {day.moves.length + leaving.length === 0 && <span className="text-sm text-muted">No adds or drops this day</span>}
        {day.moves.map(move => {
          const note = moveNote(move, day.date)
          return (
            <span key={move.id} className="flex flex-wrap items-baseline gap-x-2 text-sm" data-testid="roster-day-move">
              <span className="text-xs tabular-nums text-muted">{moveTime(move, day.date)}</span>
              {move.added.map(p => name(p, '+', ADDED_TEXT))}
              {move.dropped.map(p => name(p, '−', 'text-danger'))}
              {note && <span className="text-xs text-muted">{note}</span>}
            </span>
          )
        })}
        {leaving.length > 0 && (
          <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
            {leaving.map(player => name({ player_id: player.player_id, name: player.player_name, on_roster: true }, '−', 'text-danger'))}
            <span className="text-xs text-muted">after this night</span>
          </span>
        )}
      </div>
    </div>
  )
}
