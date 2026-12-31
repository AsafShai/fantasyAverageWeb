import { useId } from 'react'
import InjuryBadge from '../InjuryBadge'
import { PlayerHeadshot } from '../PlayerHeadshot'
import { badgeFromStatus } from '../../utils/injuryBadges'
import { Button, Dialog, Heading, Toggle } from '../../ui'
import { changeScope, LINEUP_SORTS, type LineupChange, type LineupScope, type LineupSort, type TeamLineup } from '../../hooks/useLineups'

function PeopleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-3.5 fill-current">
      <circle cx="7" cy="6.5" r="3" />
      <path d="M1.5 16.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5z" />
      <circle cx="14.5" cy="7.5" r="2.3" />
      <path d="M13.2 11.4c3-.5 5.3 1.4 5.3 4.1v1h-4.4c0-2-.3-3.7-.9-5.1z" />
    </svg>
  )
}

/** The button beside a row's minutes: amber when a significant teammate
 *  does not play tonight, blue when the visitor changed who plays. */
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
  const label = edited ? 'Edited' : out.length > 0 ? `${out.length} out` : 'Lineup'
  return (
    <Button variant="outline" size="xs"
      onClick={onOpen}
      aria-label={`Who plays for ${team}. ${why}${mine}`}
      title={`${why}${mine}. Change who plays for ${team}`}
      className={`relative inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-2 py-1 text-2xs font-semibold ${edited ? 'border-line-blue-strong text-accent' : out.length > 0 ? 'text-ink-3' : 'text-muted'}`}
    >
      <PeopleIcon />
      {label}
      {(edited || out.length > 0) && (
        <span aria-hidden="true" className={`size-1.5 rounded-full ${edited ? 'bg-accent' : 'bg-warning-solid'}`} />
      )}
    </Button>
  )
}

/** Who plays tonight around one player: every significant teammate with his injury
 *  status, and whether the projections take him as playing. */
export function LineupDialog({ lineup, player, playerIds, scope, onScope, sort, onSort, onSetPlays, onReset, onClose }: {
  lineup: TeamLineup
  playerIds?: Map<string, number>
  player?: { name: string; minutes: number }
  scope: LineupScope
  onScope: (scope: LineupScope) => void
  sort: LineupSort
  onSort: (sort: LineupSort) => void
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
        <div role="group" aria-label="Apply injury override to" className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>Apply to</span>
          <span className="inline-flex min-w-0 rounded-full border border-line bg-sunken p-0.5">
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
        <p className="mt-3 flex items-center gap-2.5 rounded-xl bg-sunken px-3 py-2 text-sm text-ink-3" aria-live="polite">
          <PlayerHeadshot playerId={playerIds?.get(player.name)} size={32} loading="eager" />
          <span>{player.name}: default now <span className="font-semibold tabular-nums text-ink">{player.minutes.toFixed(1)} min</span></span>
        </p>
      )}
      <div role="group" aria-label="Sort teammates by" className="mt-3 flex items-center gap-2 text-xs text-muted">
        <span>Sort by</span>
        <span className="inline-flex rounded-full border border-line bg-sunken p-0.5">
          {LINEUP_SORTS.map((s) => (
            <Toggle key={s.value} look="pill" on={sort === s.value} onClick={() => onSort(s.value)} className="px-3 py-1 text-2xs">{s.label}</Toggle>
          ))}
        </span>
      </div>
      {/* A new order starts from its top, so it is a new list. */}
      <ul key={sort} aria-label="Teammates" className="mt-2 max-h-[17.5rem] divide-y divide-line-soft overflow-y-auto overscroll-contain rounded-xl border border-line">
        {lineup.players.length === 0 && <li className="px-3 py-2.5 text-sm text-muted">No other {lineup.team} player gets significant minutes.</li>}
        {lineup.players.map((p) => (
          <li key={p.name} className="flex items-center gap-2.5 px-3 py-2">
            <PlayerHeadshot playerId={playerIds?.get(p.name)} size={32} loading="eager" className={p.plays ? '' : 'opacity-50 grayscale'} />
            <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-medium text-ink">
              <span className="truncate">{p.name}</span>
              <span className="shrink-0"><InjuryBadge info={badgeFromStatus(p.name, p.status, p.source, { injury_return: p.returnDate })} /></span>
            </span>
            {p.plays !== p.reportedPlays && <span className="rounded-full bg-chip-blue px-1.5 py-0.5 text-2xs font-semibold text-on-chip-blue">Edited</span>}
            <span className="text-xs tabular-nums text-muted">{Math.round(p.minutes)} min</span>
            <Button variant="plain" size="bare"
              role="switch"
              aria-checked={p.plays}
              aria-label={`${p.name} plays`}
              title={p.plays ? 'Taken as playing. Press to take him out' : 'Taken as not playing. Press to count him in'}
              onClick={() => onSetPlays(p.name, !p.plays)}
              className={`inline-flex w-[4.75rem] items-center justify-center gap-1 rounded-full border px-2 py-1 text-xs font-semibold ${
                p.plays ? 'border-line bg-chip-green text-on-chip-green' : 'border-line bg-chip-red text-on-chip-red'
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
  playerIds?: Map<string, number>
  onDrop: (key: string) => void
  onResetAll: () => void
  stalled?: number
  onRetry?: () => void
}) {
  if (changes.length === 0 && !stalled) return null
  if (changes.length === 0) return <div className="rounded-xl border border-line bg-surface px-3 py-2.5"><Stalled count={stalled!} onRetry={onRetry} /></div>
  return (
    <div role="group" aria-label="Your lineup changes" className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2.5">
      <span className="mr-1 text-sm font-semibold text-ink">Your lineup changes</span>
      {changes.map((c) => (
        <span key={c.key} className="inline-flex items-stretch overflow-hidden rounded-full border border-line bg-sunken text-xs">
          <span className={`inline-flex items-center gap-1.5 py-1 pr-2.5 font-semibold ${c.player ? 'bg-sunken-2 pl-1 text-ink' : 'bg-chip-blue pl-3 text-on-chip-blue'}`}>
            {c.player && <PlayerHeadshot playerId={playerIds?.get(c.player)} size={22} loading="eager" />}
            {c.player ? <>Only {c.player}</> : <>All of {c.team}</>}
          </span>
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
