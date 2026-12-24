import { memo, useCallback } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { LastYearStats, AdpPlayer, AdpMetric } from '../../../types/api'
import { LAST_YEAR_COLS, formatLastYearStat, blendRankValue, BLEND_LABEL, formatAdp, blendValue } from '../../../utils/adp'
import FooterStat from '../../../components/draft/FooterStat'
import PlayerIdentityCell from '../../../components/draft/PlayerIdentityCell'
import { Button, RowButton } from '../../../ui'

/** One player of the pre-draft rankings, as a sortable row. */

export type StatsFrom = 'actual' | 'projection'

function DeltaBadge({ rank, compareRank }: { rank: number; compareRank: number | null }) {
  if (compareRank == null) return <span className="text-faint">—</span>
  const delta = rank - compareRank
  const cls =
    delta < 0
      ? 'text-good'
      : delta > 0
        ? 'text-bad'
        : 'text-faint'
  return <span className={`tabular-nums font-medium ${cls}`}>{delta > 0 ? `+${delta}` : delta}</span>
}

function LastYearCells({ stats }: { stats?: LastYearStats | null }) {
  return (
    <div className="hidden lg:flex items-center shrink-0">
      {LAST_YEAR_COLS.map((col) => (
        <div key={col.key} className="w-11 text-right tabular-nums text-xs text-ink-4">
          {stats ? formatLastYearStat(stats[col.key], col.pct, col.whole) : '—'}
        </div>
      ))}
    </div>
  )
}

export const RankRowFooter = memo(function RankRowFooter({
  player,
  rank,
  lastRank,
  stats,
  metric,
}: {
  player: AdpPlayer
  rank: number
  lastRank: number | null
  stats?: LastYearStats | null
  metric: AdpMetric
}) {
  const other: AdpMetric = metric === 'adp' ? 'rank' : 'adp'
  return (
    <div className="lg:hidden mt-2 w-full space-y-1.5">
      <div className="grid grid-cols-4 gap-x-1 gap-y-1.5 rounded-md bg-tint-blue ring-1 ring-inset ring-line-blue py-1.5 px-0.5">
        <FooterStat label="Blend #">{blendRankValue(player, metric) ?? '—'}</FooterStat>
        <FooterStat label={BLEND_LABEL[metric]}>{formatAdp(blendValue(player, metric))}</FooterStat>
        <FooterStat label="Δ Blend">
          <DeltaBadge rank={rank} compareRank={blendRankValue(player, metric)} />
        </FooterStat>
        <FooterStat label={`Δ ${BLEND_LABEL[other]}`}>
          <DeltaBadge rank={rank} compareRank={blendRankValue(player, other)} />
          {blendRankValue(player, other) != null ? (
            <span className="ml-1 text-3xs text-faint">#{blendRankValue(player, other)}</span>
          ) : null}
        </FooterStat>
        <FooterStat label="Δ Last">
          <DeltaBadge rank={rank} compareRank={lastRank} />
        </FooterStat>
      </div>
      <div className="grid grid-cols-4 gap-x-1 gap-y-1.5">
        {LAST_YEAR_COLS.map((col) => (
          <FooterStat key={col.key} label={col.label}>
            {stats ? formatLastYearStat(stats[col.key], col.pct, col.whole) : '—'}
          </FooterStat>
        ))}
      </div>
    </div>
  )
})

export const RankRowBody = memo(function RankRowBody({
  player,
  rank,
  lastRank,
  stats,
  metric,
  onOpen,
}: {
  player: AdpPlayer
  rank: number
  lastRank: number | null
  stats?: LastYearStats | null
  metric: AdpMetric
  /** The keyboard's way to what a press on the row does. */
  onOpen?: () => void
}) {
  const other: AdpMetric = metric === 'adp' ? 'rank' : 'adp'
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="w-6 lg:w-10 shrink-0 text-right tabular-nums text-sm font-semibold text-ink-3">
          {onOpen ? <RowButton aria-label={`${rank}, ${player.name}, select`} onClick={onOpen}>{rank}</RowButton> : rank}
        </div>
        <div className="min-w-0 flex-1">
          <PlayerIdentityCell
            name={player.name}
            playerId={player.espn_id}
            photoUrl={player.photo_url}
            teamAbbr={player.team_abbr}
            positions={player.positions}
            rowSelectOnMobile
            splitMetaOnMobile
          />
        </div>
        <LastYearCells stats={stats} />
        <div
          className="hidden lg:block w-24 shrink-0 text-right text-sm tabular-nums text-muted"
          title={`Pick order if the board were sorted by ${BLEND_LABEL[metric]}`}
        >
          {blendRankValue(player, metric) ?? '—'}
        </div>
        <div className="hidden lg:block w-16 shrink-0 text-right text-sm tabular-nums text-muted">
          {formatAdp(blendValue(player, metric))}
        </div>
        <div className="hidden lg:block w-14 shrink-0 text-right text-sm">
          <DeltaBadge rank={rank} compareRank={blendRankValue(player, metric)} />
        </div>
        <div className="hidden lg:block w-16 shrink-0 text-right text-sm">
          <DeltaBadge rank={rank} compareRank={blendRankValue(player, other)} />
          {/* The baseline this delta is measured against belongs on screen: it is the other
              metric's ordinal, and no other column on this view shows it. */}
          {blendRankValue(player, other) != null ? (
            <div className="text-3xs text-faint font-normal leading-none">
              #{blendRankValue(player, other)}
            </div>
          ) : null}
        </div>
        <div className="hidden lg:block w-24 shrink-0 text-right text-sm">
          <DeltaBadge rank={rank} compareRank={lastRank} />
        </div>
      </div>
    </div>
  )
})

export const SortableRankRow = memo(function SortableRankRow({
  player,
  rank,
  lastRank,
  stats,
  metric,
  selected,
  onSelect,
  onMoveTo,
}: {
  player: AdpPlayer
  rank: number
  lastRank: number | null
  stats?: LastYearStats | null
  metric: AdpMetric
  selected: boolean
  onSelect: (id: string) => void
  onMoveTo: (id: string) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: player.id,
  })
  const select = useCallback(() => onSelect(player.id), [onSelect, player.id])
  const style = {
    transform: CSS.Translate.toString(transform),
    transition: isDragging ? undefined : transition,
  }
  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={select}
      className={`flex flex-col gap-0 px-3 py-2.5 sm:py-2 border-b border-line-soft select-none ${
        isDragging ? 'opacity-30' : ''
      } ${
        selected ? 'bg-tint-blue' : 'bg-surface hover:bg-sunken'
      }`}
    >
      <div className="flex items-center gap-1.5 sm:gap-3">
        <Button
          variant="ghost"
          size="bare"
          className="text-faint shrink-0 w-7 h-10 lg:w-8 lg:h-10 flex items-center justify-center hover:text-ink-3 cursor-grab touch-none touch-manipulation"
          aria-label={`Drag ${player.name} to reorder`}
          title="Drag to reorder"
          onClick={(e) => e.stopPropagation()}
          {...attributes}
          {...listeners}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="3" r="1.4" />
            <circle cx="11" cy="3" r="1.4" />
            <circle cx="5" cy="8" r="1.4" />
            <circle cx="11" cy="8" r="1.4" />
            <circle cx="5" cy="13" r="1.4" />
            <circle cx="11" cy="13" r="1.4" />
          </svg>
        </Button>
        <RankRowBody player={player} rank={rank} lastRank={lastRank} stats={stats} metric={metric} onOpen={select} />
        <Button
          size="xs"
          aria-label={`Move ${player.name} to a rank`}
          onClick={(e) => {
            e.stopPropagation()
            onMoveTo(player.id)
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className="text-ink-4 rounded-md hidden sm:inline-flex shrink-0 w-[4.5rem]"
        >
          Move to
        </Button>
      </div>
      <RankRowFooter player={player} rank={rank} lastRank={lastRank} stats={stats} metric={metric} />
    </div>
  )
})
