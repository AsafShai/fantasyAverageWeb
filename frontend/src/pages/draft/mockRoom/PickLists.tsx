import { teamLabel, type MockSessionPlayer, type MockSession } from '../../../utils/mockDraft'
import { Button } from '../../../ui'
import type { AdpPlayer } from '../../../types/api'
import PlayerIdentityCell from '../../../components/draft/PlayerIdentityCell'
import { espnHeadshotUrl } from './roomShared'

/** Queue, untouchables and pick history of the mock draft room. */

export function QueueBar({
  queuedPlayers,
  onRemove,
  onDraft,
  userTurn,
  canDraft,
  snap,
}: {
  queuedPlayers: MockSessionPlayer[]
  onRemove: (id: string) => void
  onDraft: (id: string) => void
  userTurn: boolean
  canDraft: (player: MockSessionPlayer) => boolean
  snap: boolean
}) {
  if (queuedPlayers.length === 0) return null
  return (
    <div className="px-4 py-2 border-b border-line-blue/50 bg-selected min-w-0 w-full overflow-hidden">
      <div className="text-3xs uppercase tracking-wide text-link-strong font-semibold">
        Queue · {queuedPlayers.length}
      </div>
      <ol
        className={
          snap
            ? 'mt-1.5 flex gap-2 min-w-0 overflow-x-auto overscroll-x-contain snap-x snap-proximity pb-1 [scrollbar-width:thin]'
            : 'mt-1.5 flex flex-wrap gap-1.5'
        }
      >
        {queuedPlayers.map((player, i) => (
          <li
            key={player.id}
            className={`inline-flex items-center gap-1.5 rounded-md border border-line-blue bg-surface px-2 text-xs shrink-0 max-w-[min(100%,16rem)] ${
              snap ? 'snap-start py-1.5' : 'py-1'
            }`}
          >
            <span className="tabular-nums font-extrabold text-link-strong">{i + 1}</span>
            <span className="font-semibold text-ink-2 truncate">{player.name}</span>
            {player.team_abbr ? (
              <span className="text-3xs font-semibold text-faint shrink-0">{player.team_abbr}</span>
            ) : null}
            <Button variant="primary" size="bare"
              disabled={!userTurn || !canDraft(player)}
              title={userTurn && !canDraft(player) ? 'No open roster spot for this player' : undefined}
              aria-label={`Draft ${player.name}`}
              onClick={() => onDraft(player.id)}
              className={`shrink-0 rounded font-bold ${snap ? 'min-h-11 px-2.5 text-xs' : 'px-1.5 py-0.5 text-3xs'}`}
            >
              Draft
            </Button>
            <button
              type="button"
              aria-label={`Remove ${player.name} from queue`}
              onClick={() => onRemove(player.id)}
              className={
                snap
                  ? 'ml-0.5 min-w-11 min-h-11 -my-1 shrink-0 rounded text-lg font-bold leading-none flex items-center justify-center text-muted hover:text-ink-2 hover:bg-sunken-2'
                  : 'ml-0.5 w-4 h-4 rounded text-2xs font-bold leading-none flex items-center justify-center text-faint hover:text-ink-3 hover:bg-sunken-2'
              }
            >
              ×
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function UntouchableBar({
  players,
  onRemove,
  onDraft,
  userTurn,
  canDraft,
  snap,
}: {
  players: MockSessionPlayer[]
  onRemove: (id: string) => void
  onDraft: (id: string) => void
  userTurn: boolean
  canDraft: (player: MockSessionPlayer) => boolean
  snap: boolean
}) {
  if (players.length === 0) return null
  return (
    <div className="px-4 py-2 border-b border-line-amber/50 bg-chip-amber/40 min-w-0 w-full overflow-hidden">
      <div className="text-3xs uppercase tracking-wide text-on-chip-amber font-semibold">
        Untouchable to bots · {players.length}
      </div>
      <ul
        className={
          snap
            ? 'mt-1.5 flex gap-2 min-w-0 overflow-x-auto overscroll-x-contain snap-x snap-proximity pb-1 [scrollbar-width:thin]'
            : 'mt-1.5 flex flex-wrap gap-1.5'
        }
      >
        {players.map((player) => (
          <li
            key={player.id}
            className={`inline-flex items-center gap-1.5 rounded-md border border-line-amber bg-surface px-2 text-xs shrink-0 max-w-[min(100%,16rem)] ${
              snap ? 'snap-start py-1.5' : 'py-1'
            }`}
          >
            <span className="font-semibold text-ink-2 truncate">{player.name}</span>
            {player.team_abbr ? (
              <span className="text-3xs font-semibold text-faint shrink-0">{player.team_abbr}</span>
            ) : null}
            <Button variant="primary" size="bare"
              disabled={!userTurn || !canDraft(player)}
              title={userTurn && !canDraft(player) ? 'No open roster spot for this player' : undefined}
              aria-label={`Draft ${player.name}`}
              onClick={() => onDraft(player.id)}
              className={`shrink-0 rounded font-bold ${snap ? 'min-h-11 px-2.5 text-xs' : 'px-1.5 py-0.5 text-3xs'}`}
            >
              Draft
            </Button>
            <button
              type="button"
              aria-label={`Let bots draft ${player.name}`}
              onClick={() => onRemove(player.id)}
              className={
                snap
                  ? 'ml-0.5 min-w-11 min-h-11 -my-1 shrink-0 rounded text-lg font-bold leading-none flex items-center justify-center text-muted hover:text-ink-2 hover:bg-sunken-2'
                  : 'ml-0.5 w-4 h-4 rounded text-2xs font-bold leading-none flex items-center justify-center text-faint hover:text-ink-3 hover:bg-sunken-2'
              }
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function PickHistoryList({
  session,
  detailsById,
  stacked,
  ascending = false,
  className,
}: {
  session: MockSession
  detailsById: ReadonlyMap<string, AdpPlayer>
  stacked: boolean
  ascending?: boolean
  className?: string
}) {
  const picks = ascending ? session.picks : [...session.picks].reverse()
  const latestPick = session.picks[session.picks.length - 1]?.pick
  if (session.picks.length === 0) {
    return (
      <ol className={className ?? 'max-h-[70vh] overflow-auto'}>
        <li className="px-4 py-6 text-sm text-faint">No picks yet.</li>
      </ol>
    )
  }
  return (
    <ol className={className ?? 'max-h-[70vh] overflow-auto divide-y divide-line-soft'}>
      {picks.map((pk) => {
        const player = session.players[pk.playerId]
        const full = player ? detailsById.get(player.id) : undefined
        if (stacked) {
          return (
            <li
              key={pk.pick}
              className={`px-4 py-3 space-y-2 ${
                ascending && pk.pick === latestPick ? 'bg-tint-blue' : ''
              }`}
            >
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-muted">
                <span className="font-bold tabular-nums text-ink-3">#{pk.pick}</span>
                <span>
                  Round {pk.round}, pick {pk.pickInRound}
                </span>
                <span>{teamLabel(pk.team, session.userTeam)}</span>
              </div>
              {player ? (
                <PlayerIdentityCell
                  link={false}
                  name={player.name}
                  playerId={player.espn_id}
                  photoUrl={full?.photo_url || espnHeadshotUrl(player.espn_id)}
                  teamAbbr={player.team_abbr}
                  positions={player.positions}
                  splitMetaOnMobile
                />
              ) : (
                <span className="font-medium">{pk.playerId}</span>
              )}
            </li>
          )
        }
        return (
          <li key={pk.pick} className="px-4 py-2 flex items-center gap-3 text-sm">
            <span className="w-10 shrink-0 text-xs font-semibold text-faint">#{pk.pick}</span>
            <span className="w-28 shrink-0 text-xs text-muted">
              Round {pk.round}, pick {pk.pickInRound}
            </span>
            <span className="w-24 shrink-0 text-xs text-muted">{teamLabel(pk.team, session.userTeam)}</span>
            {player ? (
              <div className="min-w-0 flex-1">
                <PlayerIdentityCell
                  link={false}
                  name={player.name}
                  playerId={player.espn_id}
                  photoUrl={full?.photo_url || espnHeadshotUrl(player.espn_id)}
                  teamAbbr={player.team_abbr}
                  positions={player.positions}
                />
              </div>
            ) : (
              <span className="font-medium">{pk.playerId}</span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
