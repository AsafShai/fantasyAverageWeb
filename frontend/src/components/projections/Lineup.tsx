import { useId } from 'react'
import InjuryBadge from '../InjuryBadge'
import { PlayerHeadshot } from '../PlayerHeadshot'
import { badgeFromStatus } from '../../utils/injuryBadges'
import { Button, Dialog, Heading, Toggle } from '../../ui'
import { changeScope, type LineupChange, type LineupScope, type TeamLineup } from '../../hooks/useLineups'

function PeopleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 fill-current">
      <circle cx="7" cy="6.5" r="3" />
      <path d="M1.5 16.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5z" />
      <circle cx="14.5" cy="7.5" r="2.3" />
      <path d="M13.2 11.4c3-.5 5.3 1.4 5.3 4.1v1h-4.4c0-2-.3-3.7-.9-5.1z" />
    </svg>
  )
}

/** The small button beside a row's minutes: lit when a significant teammate
 *  does not play tonight, blue (icon and dot) when the visitor changed who plays. */
export function LineupButton({ team, out, edited, onOpen }: {
  team: string
  out: string[]
  edited: boolean
  onOpen: () => void
}) {
  const why = out.length > 0
    ? `Minutes adjusted: ${out.join(', ')} ${out.length === 1 ? 'does' : 'do'} not play`
    : 'Everyone significant plays'
  const mine = edited ? ' (your change, not the injury report)' : ''
  return (
    <Button variant="plain" size="bare"
      onClick={onOpen}
      aria-label={`Who plays for ${team}. ${why}${mine}`}
      title={`${why}${mine}. Change who plays for ${team}`}
      className={`relative rounded p-1 leading-none hover:bg-sunken-2 ${edited ? 'text-accent' : out.length > 0 ? 'text-ink-3' : 'text-faint'}`}
    >
      <PeopleIcon />
      {(edited || out.length > 0) && (
        <span aria-hidden="true" className={`absolute right-0 top-0 size-2 rounded-full ring-2 ring-surface ${edited ? 'bg-accent' : 'bg-warning-solid'}`} />
      )}
    </Button>
  )
}

/** Who plays tonight for one team: every significant player with his injury
 *  status, and whether the projections take him as playing. */
export function LineupDialog({ lineup, player, playerIds, scope, onScope, onSetPlays, onReset, onClose }: {
  lineup: TeamLineup
  /** Each player's id by name, for his photo. */
  playerIds?: Map<string, number>
  /** The player whose row opened this, with the default minutes his slider has now. */
  player?: { name: string; minutes: number }
  /** A change moves every row of the team, or only this player's. */
  scope: LineupScope
  onScope: (scope: LineupScope) => void
  onSetPlays: (name: string, plays: boolean) => void
  onReset: () => void
  onClose: () => void
}) {
  const titleId = useId()
  return (
    <Dialog onClose={onClose} labelledBy={titleId} size="md">
      <Heading id={titleId} as="h2" size="card">Who plays · {lineup.team}</Heading>
      <p className="mt-1 text-sm text-muted">
        Out, Doubtful and Suspended count as not playing. Change who plays to see the minutes move.
      </p>
      {player && (
        <div role="group" aria-label="Apply injury override to" className="mt-3 flex items-center gap-2 text-xs text-muted">
          <span>Apply injury override to</span>
          <span className="inline-flex min-w-0 rounded-full border border-line bg-sunken-2/90 p-0.5">
            <Toggle look="pill" on={scope === 'team'} onClick={() => onScope('team')} className="px-3 py-1 text-2xs">
              All of {lineup.team}
            </Toggle>
            <Toggle look="pill" on={scope === 'player'} onClick={() => onScope('player')} className="truncate px-3 py-1 text-2xs">
              Only {player.name}
            </Toggle>
          </span>
        </div>
      )}
      {player && (
        <p className="mt-3 flex items-center gap-2.5 rounded-md bg-sunken px-3 py-2 text-sm text-ink-3" aria-live="polite">
          <PlayerHeadshot playerId={playerIds?.get(player.name)} size={36} loading="eager" />
          <span>{player.name}: default now <span className="font-semibold tabular-nums text-ink">{player.minutes.toFixed(1)} min</span></span>
        </p>
      )}
      <ul className="mt-3 divide-y divide-line-soft">
        {lineup.players.map((p) => (
          <li key={p.name} className="flex items-center gap-2 py-2">
            <PlayerHeadshot playerId={playerIds?.get(p.name)} size={32} loading="eager" className={p.plays ? '' : 'opacity-50 grayscale'} />
            <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-medium text-ink">
              <span className="truncate">{p.name}</span>
              <span className="shrink-0"><InjuryBadge info={badgeFromStatus(p.name, p.status, p.source)} /></span>
            </span>
            {p.plays !== p.reportedPlays && <span className="rounded bg-chip-blue px-1.5 py-0.5 text-2xs font-semibold text-on-chip-blue">Edited</span>}
            <span className="text-xs tabular-nums text-muted">{Math.round(p.minutes)} min</span>
            <Button variant="plain" size="bare"
              role="switch"
              aria-checked={p.plays}
              aria-label={`${p.name} plays`}
              title={p.plays ? 'Taken as playing. Press to take him out' : 'Taken as not playing. Press to count him in'}
              onClick={() => onSetPlays(p.name, !p.plays)}
              className={`inline-flex w-20 items-center justify-center gap-1 rounded-full border px-2 py-1 text-xs font-semibold ${
                p.plays ? 'border-line bg-sunken text-good' : 'border-line bg-sunken text-bad'
              } ${p.plays !== p.reportedPlays ? 'border-line-blue-strong' : ''}`}
            >
              <span aria-hidden="true">{p.plays ? '✓' : '✕'}</span> {p.plays ? 'Plays' : 'Out'}
            </Button>
          </li>
        ))}
      </ul>
      {lineup.failed && <p role="alert" className="mt-2 text-sm text-danger">Could not update the minutes. Try again.</p>}
      <div className="mt-4 flex items-center justify-between gap-2">
        <Button variant="outline" size="sm" onClick={onReset} disabled={!lineup.edited}>↺ {scope === 'player' ? 'Reset' : 'Reset to injury report'}</Button>
        <span className="text-xs text-muted" aria-live="polite">{lineup.pending ? 'Updating…' : lineup.edited ? 'Your what-if' : 'As reported'}</span>
        <Button variant="primary" size="sm" onClick={onClose}>Done</Button>
      </div>
    </Dialog>
  )
}

/** Above the table: every what-if in force, so a change that moves a whole
 *  team is never out of sight, each with its own undo. */
/** Changes of another game day the server did not answer for this one: they are kept for theirs. */
function Stalled({ count, onRetry }: { count: number; onRetry?: () => void }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-xs font-medium text-warning-strong">
      {count === 1 ? 'A lineup change' : `${count} lineup changes`} could not be applied to this game day.
      <Button variant="plain" size="bare" onClick={onRetry} className="font-semibold underline">Try again</Button>
    </span>
  )
}

export function LineupChanges({ changes, playerIds, onDrop, onResetAll, stalled, onRetry }: {
  changes: LineupChange[]
  /** Each player's id by name, for his photo. */
  playerIds?: Map<string, number>
  onDrop: (key: string) => void
  onResetAll: () => void
  /** How many changes, made for another game day, could not be applied to this one. */
  stalled?: number
  onRetry?: () => void
}) {
  if (changes.length === 0 && !stalled) return null
  if (changes.length === 0) return <div className="mb-3"><Stalled count={stalled!} onRetry={onRetry} /></div>
  return (
    <div role="group" aria-label="Your lineup changes" className="mb-3 flex flex-wrap items-center gap-2">
      <span className="mr-1 text-sm font-semibold text-ink">Your lineup changes</span>
      {changes.map((c) => (
        <span key={c.key} className="inline-flex items-stretch overflow-hidden rounded-full border border-line bg-surface text-xs shadow-sm">
          {/* Who it applies to: a team in blue, one player with his photo. */}
          <span className={`inline-flex items-center gap-1.5 py-1 pr-2.5 font-semibold ${c.player ? 'bg-sunken-2 pl-1 text-ink' : 'bg-chip-blue pl-3 text-on-chip-blue'}`}>
            {c.player && <PlayerHeadshot playerId={playerIds?.get(c.player)} size={22} loading="eager" />}
            {c.player ? <>Only {c.player}</> : <>All of {c.team}</>}
          </span>
          {/* What changed for them. */}
          <span className="inline-flex items-center gap-2.5 px-2.5 font-medium">
            {c.out.map((n) => <span key={n} className="text-bad">✕ {n}</span>)}
            {c.plays.map((n) => <span key={n} className="text-good">✓ {n}</span>)}
          </span>
          <Button variant="plain" size="bare" onClick={() => onDrop(c.key)}
            aria-label={`Undo the change for ${changeScope(c)}`} title="Undo this change"
            className="border-l border-line px-2 leading-none text-muted hover:bg-sunken-2 hover:text-ink">✕</Button>
        </span>
      ))}
      {!!stalled && <Stalled count={stalled} onRetry={onRetry} />}
      <Button variant="outline" size="sm" onClick={onResetAll} className="ml-auto">↺ Reset to injury report</Button>
    </div>
  )
}
