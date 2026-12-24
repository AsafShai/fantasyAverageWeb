import PlayerIdentityCell from './PlayerIdentityCell'
import { LAST_YEAR_COLS, formatAdp, formatLastYearStat } from '../../utils/adp'
import type { AdpPlayer, LastYearStats } from '../../types/api'
import { Heading, Button, Dialog, StatTile, CloseIcon } from '../../ui'

function signedDelta(rank: number, compareRank: number | null): { text: string; className: string } {
  if (compareRank == null) return { text: '—', className: 'text-faint' }
  const delta = rank - compareRank
  if (delta < 0) return { text: String(delta), className: 'text-good' }
  if (delta > 0) return { text: `+${delta}`, className: 'text-bad' }
  return { text: '0', className: 'text-faint' }
}

export default function PlayerDetailSheet({
  player,
  rank,
  lastRank,
  stats,
  statsLabel,
  dirty,
  onClose,
  onMoveUp,
  onMoveDown,
  onMoveTo,
  onSave,
}: {
  player: AdpPlayer
  rank: number
  lastRank: number | null
  stats?: LastYearStats | null
  statsLabel?: string | null
  dirty: boolean
  onClose: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onMoveTo: () => void
  onSave: () => void
}) {
  const vsBlend = signedDelta(rank, player.blend_rank)
  const vsLast = signedDelta(rank, lastRank)

  return (
    <Dialog onClose={onClose} labelledBy="player-sheet-title" look="sheet">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="player-sheet-title" className="sr-only">
            {player.name}
          </h2>
          <PlayerIdentityCell
            name={player.name}
            playerId={player.espn_id}
            photoUrl={player.photo_url}
            teamAbbr={player.team_abbr}
            positions={player.positions}
            wrapName
            photoSize="full"
          />
        </div>
        <div className="text-right shrink-0">
          <div className="text-3xs font-semibold uppercase tracking-wide text-faint">Rank</div>
          <div className="text-2xl font-bold tabular-nums text-ink">{rank || '—'}</div>
        </div>
        <Button
          variant="ghost"
          size="bare"
          onClick={onClose}
          className="text-faint shrink-0 -mr-1 p-2"
          aria-label="Close"
        >
          <CloseIcon />
        </Button>
      </div>

      <section className="mt-4">
        <Heading as="h3" size="label" className="mb-2">
          {statsLabel || 'Stats'}
        </Heading>
        <div className="grid grid-cols-4 gap-2">
          {LAST_YEAR_COLS.map((col) => (
            <StatTile
              key={col.key}
              label={col.label}
              value={stats ? formatLastYearStat(stats[col.key], col.pct, col.whole) : '—'}
            />
          ))}
        </div>
      </section>

      <section className="mt-4">
        <Heading as="h3" size="label" className="mb-2">Rankings</Heading>
        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-line px-3 py-2">
            <dt className="text-3xs font-semibold uppercase tracking-wide text-faint">Blend ranking</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums">{player.blend_rank ?? '—'}</dd>
          </div>
          <div className="rounded-lg border border-line px-3 py-2">
            <dt className="text-3xs font-semibold uppercase tracking-wide text-faint">Blend ADP</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums">{formatAdp(player.blend)}</dd>
          </div>
          <div className="rounded-lg border border-line px-3 py-2">
            <dt className="text-3xs font-semibold uppercase tracking-wide text-faint">Δ vs Blend</dt>
            <dd className={`mt-0.5 text-sm font-semibold tabular-nums ${vsBlend.className}`}>{vsBlend.text}</dd>
          </div>
          <div className="rounded-lg border border-line px-3 py-2">
            <dt className="text-3xs font-semibold uppercase tracking-wide text-faint">Δ vs Last Rankings</dt>
            <dd className={`mt-0.5 text-sm font-semibold tabular-nums ${vsLast.className}`}>{vsLast.text}</dd>
          </div>
        </dl>
      </section>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <Button onClick={onMoveUp} className="py-2.5 font-semibold">
          ↑ Up
        </Button>
        <Button onClick={onMoveDown} className="py-2.5 font-semibold">
          ↓ Down
        </Button>
        <Button onClick={onMoveTo} className="py-2.5 font-semibold">
          Move to
        </Button>
      </div>
      {dirty ? (
        <Button variant="primary" onClick={onSave} size="md" className="w-full mt-2 py-2.5">
          Save rankings
        </Button>
      ) : null}
    </Dialog>
  )
}
