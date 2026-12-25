import { memo } from 'react'
import type { PlayerSortKey, SortDir } from './roomShared'
import { SortHeader, STEADY_ARROWS, Button, Toggle, Dialog, CloseIcon, Heading, StatTile } from '../../../ui'
import type { MockSessionPlayer } from '../../../utils/mockDraft'
import type { LastYearStats } from '../../../types/api'
import { ROW_EDGE } from '../draftRoom.tones'
import PlayerIdentityCell from '../../../components/draft/PlayerIdentityCell'
import { LAST_YEAR_COLS, formatLastYearStat } from '../../../utils/adp'

/** The player pool of the mock draft room: table row, phone card and the phone sheet of one player. */

export function PlayerSortHeader({
  label,
  col,
  sortBy,
  sortDir,
  onSort,
  align = 'right',
}: {
  label: string
  col: PlayerSortKey
  sortBy: PlayerSortKey
  sortDir: SortDir
  onSort: (col: PlayerSortKey) => void
  align?: 'left' | 'right'
}) {
  const active = sortBy === col
  return (
    <SortHeader
      active={active}
      dir={sortDir}
      onSort={() => onSort(col)}
      align={align}
      mark={STEADY_ARROWS}
      label={col === 'rk' ? 'Rank' : undefined}
      className={`p-0 font-semibold whitespace-nowrap ${align === 'left' ? 'text-left' : 'text-right'} ${
        col !== 'rk' && col !== 'name' ? 'hidden lg:table-cell' : ''
      }`}
      buttonClassName="w-full min-h-9 px-2 py-2 hover:text-ink-2"
    >
      {label}
    </SortHeader>
  )
}

export const MockPlayerTableRow = memo(function MockPlayerTableRow({
  player,
  rank,
  photoUrl,
  stats,
  madeLabel,
  inQueue,
  untouchable,
  isSuggested,
  userTurn,
  canDraft,
  showHold,
  onDraft,
  onToggleQueue,
  onToggleUntouchable,
}: {
  player: MockSessionPlayer
  rank: number | undefined
  photoUrl: string | null
  stats: LastYearStats | null | undefined
  madeLabel: string | null
  inQueue: boolean
  untouchable: boolean
  isSuggested: boolean
  userTurn: boolean
  canDraft: boolean
  showHold: boolean
  onDraft: (id: string) => void
  onToggleQueue: (id: string) => void
  onToggleUntouchable: (id: string) => void
}) {
  return (
    <tr
      className={`border-t border-line-soft ${
        madeLabel
          ? 'opacity-70'
          : inQueue
            ? `bg-tint-blue ${ROW_EDGE[isSuggested && userTurn ? 'suggested' : 'queued']}`
            : untouchable
              ? `bg-tint-amber ${ROW_EDGE.untouchable}`
              : ''
      }`}
    >
      <td className="px-2 py-2 tabular-nums text-xs text-muted">{rank}</td>
      <th scope="row" className="ui-row-name px-2 py-2 min-w-[12rem]">
        <PlayerIdentityCell
          link={false}
          name={player.name}
          playerId={player.espn_id}
          photoUrl={photoUrl}
          teamAbbr={player.team_abbr}
          positions={player.positions}
        />
      </th>
      <td className="px-2 py-2">
        {madeLabel ? (
          <span className="inline-block text-2xs font-semibold text-ink-4">{madeLabel}</span>
        ) : (
          <div className="flex items-center gap-3">
            <Button
              variant="primary"
              size="xs"
              disabled={!userTurn || !canDraft}
              title={userTurn && !canDraft ? 'No open roster spot for this player' : undefined}
              aria-label={`Draft ${player.name}`}
              onClick={() => onDraft(player.id)}
              className={`font-bold ${userTurn && canDraft ? 'ring-2 ring-glow shadow-md' : ''}`}
            >
              Draft
            </Button>
            <Toggle look="outline" on={inQueue}
              aria-label={inQueue ? `Remove ${player.name} from queue` : `Add ${player.name} to queue`}
              onClick={() => onToggleQueue(player.id)}
              className="flex h-7 w-7 items-center justify-center p-0 text-sm font-bold leading-none text-ink-3"
            >
              {inQueue ? '−' : '+'}
            </Toggle>
            {showHold ? (
              <Toggle look="outline" on={untouchable}
                aria-label={untouchable ? `Let bots draft ${player.name}` : `Make ${player.name} untouchable to bots`}
                title="Untouchable to bots"
                onClick={() => onToggleUntouchable(player.id)}
                className={`font-bold ${untouchable ? 'border-warning-solid bg-warning-solid' : 'text-ink-3'}`}
              >
                {untouchable ? 'Held' : 'Hold'}
              </Toggle>
            ) : null}
          </div>
        )}
      </td>
      {LAST_YEAR_COLS.map((col) => (
        <td key={col.key} className="text-right px-2 py-2 tabular-nums text-xs hidden lg:table-cell">
          {formatLastYearStat(stats?.[col.key], col.pct, col.whole)}
        </td>
      ))}
    </tr>
  )
})

function MockCardStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 text-center">
      <div className="text-4xs uppercase tracking-wide text-faint leading-none">{label}</div>
      <div className="mt-0.5 tabular-nums text-2xs text-ink-3 leading-tight">{value}</div>
    </div>
  )
}

export const MockPlayerCard = memo(function MockPlayerCard({
  player,
  rank,
  photoUrl,
  stats,
  madePick,
  inQueue,
  untouchable,
  isSuggested,
  userTurn,
  canDraft,
  showHold,
  onOpen,
  onDraft,
  onToggleQueue,
  onToggleUntouchable,
}: {
  player: MockSessionPlayer
  rank: number | undefined
  photoUrl: string | null
  stats: LastYearStats | null | undefined
  madePick: number | null
  inQueue: boolean
  untouchable: boolean
  isSuggested: boolean
  userTurn: boolean
  canDraft: boolean
  showHold: boolean
  onOpen: (id: string) => void
  onDraft: (id: string) => void
  onToggleQueue: (id: string) => void
  onToggleUntouchable: (id: string) => void
}) {
  return (
    <div
      className={`px-2 py-2 min-w-0 border-b border-line-soft last:border-b-0 ${
        madePick != null
          ? 'opacity-70'
          : inQueue
            ? `bg-tint-blue ${ROW_EDGE[isSuggested && userTurn ? 'suggested' : 'queued']}`
            : untouchable
              ? `bg-tint-amber ${ROW_EDGE.untouchable}`
              : ''
      }`}
    >
      <div className="flex items-center gap-1.5 min-w-0">
      <div className="w-6 shrink-0 text-right tabular-nums text-xs font-semibold text-muted">{rank}</div>
      <button type="button" onClick={() => onOpen(player.id)} className="min-w-0 flex-1 text-left">
        <PlayerIdentityCell
          link={false}
          name={player.name}
          playerId={player.espn_id}
          photoUrl={photoUrl}
          teamAbbr={player.team_abbr}
          positions={player.positions}
          rowSelectOnMobile
        />
      </button>
      {madePick != null ? (
        <span className="shrink-0 max-w-[5.5rem] text-2xs font-semibold text-ink-4 text-right leading-tight">
          #{madePick}
        </span>
      ) : (
        <div className="flex items-center gap-1 shrink-0">
          <Button
            variant="primary"
            size="bare"
            disabled={!userTurn || !canDraft}
            title={userTurn && !canDraft ? 'No open roster spot for this player' : undefined}
            onClick={() => onDraft(player.id)}
            className={`min-h-11 px-2.5 text-xs font-bold ${userTurn && canDraft ? 'ring-2 ring-glow shadow-md' : ''}`}
          >
            Draft
          </Button>
          <Toggle look="outline" on={inQueue}
            aria-label={inQueue ? `Remove ${player.name} from queue` : `Add ${player.name} to queue`}
            onClick={() => onToggleQueue(player.id)}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-lg font-bold leading-none text-ink-3"
          >
            {inQueue ? '−' : '+'}
          </Toggle>
          {showHold ? (
            <Toggle look="outline" on={untouchable}
              aria-label={untouchable ? `Let bots draft ${player.name}` : `Make ${player.name} untouchable to bots`}
              title="Untouchable to bots"
              onClick={() => onToggleUntouchable(player.id)}
              className={`min-h-11 rounded-md font-bold ${untouchable ? 'border-warning-solid bg-warning-solid' : 'text-ink-3'}`}
            >
              {untouchable ? 'Held' : 'Hold'}
            </Toggle>
          ) : null}
        </div>
      )}
      </div>
      <div className="mt-1.5 grid grid-cols-5 gap-x-1 gap-y-1">
        {LAST_YEAR_COLS.map((col) => (
          <MockCardStat
            key={col.key}
            label={col.label}
            value={stats ? formatLastYearStat(stats[col.key], col.pct, col.whole) : '—'}
          />
        ))}
      </div>
    </div>
  )
})

export function MockPlayerSheet({
  player,
  photoUrl,
  rank,
  stats,
  statsLabel,
  userTurn,
  canDraft,
  showHold,
  inQueue,
  untouchable,
  draftedLabel,
  onClose,
  onDraft,
  onToggleQueue,
  onToggleUntouchable,
}: {
  player: MockSessionPlayer
  photoUrl: string | null
  rank: number | undefined
  stats?: LastYearStats | null
  statsLabel: string
  userTurn: boolean
  canDraft: boolean
  showHold: boolean
  inQueue: boolean
  untouchable: boolean
  draftedLabel: string | null
  onClose: () => void
  onDraft: () => void
  onToggleQueue: () => void
  onToggleUntouchable: () => void
}) {
  return (
    <Dialog onClose={onClose} labelledBy="mock-player-sheet-title" look="sheet">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="mock-player-sheet-title" className="sr-only">
            {player.name}
          </h2>
          <PlayerIdentityCell
            link={false}
            name={player.name}
            playerId={player.espn_id}
            photoUrl={photoUrl}
            teamAbbr={player.team_abbr}
            positions={player.positions}
            wrapName
            photoSize="full"
          />
        </div>
        <div className="text-right shrink-0">
          <div className="text-3xs font-semibold uppercase tracking-wide text-faint">Rank</div>
          <div className="text-2xl font-bold tabular-nums text-ink">{rank ?? '—'}</div>
        </div>
        <Button
          variant="ghost"
          size="bare"
          onClick={onClose}
          className="text-faint shrink-0 min-h-11 min-w-11 -mr-1"
          aria-label="Close"
        >
          <CloseIcon />
        </Button>
      </div>

      <section className="mt-4">
        <Heading as="h3" size="label" className="mb-2">{statsLabel}</Heading>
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

      {draftedLabel ? (
        <p className="mt-4 text-sm font-semibold text-ink-4">{draftedLabel}</p>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button
            variant="primary"
            size="touch"
            disabled={!userTurn || !canDraft}
            title={userTurn && !canDraft ? 'No open roster spot for this player' : undefined}
            onClick={onDraft}
            className="font-bold"
          >
            Draft
          </Button>
          <Toggle look="outline" on={inQueue}
            onClick={onToggleQueue}
            className="min-h-11 rounded-md px-3 text-sm font-bold text-ink-3"
          >
            {inQueue ? 'Remove from queue' : 'Add to queue'}
          </Toggle>
          {showHold ? (
            <Toggle look="outline" on={untouchable}
              onClick={onToggleUntouchable}
              className={`col-span-2 min-h-11 rounded-md px-3 text-sm font-bold ${untouchable ? 'border-warning-solid bg-warning-solid' : 'border-line-amber-strong text-on-chip-amber'}`}
            >
              {untouchable ? 'Untouchable to bots' : 'Make untouchable to bots'}
            </Toggle>
          ) : null}
        </div>
      )}
      {userTurn && !canDraft && !draftedLabel ? (
        <p className="mt-2 text-xs text-muted">No open roster spot for this player.</p>
      ) : null}
    </Dialog>
  )
}
