import { Fragment, useMemo, type ReactNode } from 'react'
import PlayerNameLink from '../PlayerNameLink'
import InfoTip from '../InfoTip'
import { METRIC_GLOSSARY, type MetricInfo } from '../../constants/metricGlossary'
import {
  CATEGORY_LABELS,
  type RankingCategory,
} from '../../utils/playerRankings'
import type { Player } from '../../types/api'
import { RankingLockNote, RankingRowLock } from './RankingsLockControls'
import {
  formatGain,
  minutesValue,
  playerRankKey,
  rankingTexts,
  rawStatText,
  type RankedRow,
  type SortCol,
} from './rankingsTableShared'
import { ariaSort, MemoRow, RowGap, SortButton, Table, useRowWindow } from '../../ui'

export interface RankingsTableProps {
  rows: RankedRow[]
  categories: RankingCategory[]
  /** The stat columns, when there are more than the categories (see withShotVolume). */
  rawColumns?: RankingCategory[]
  sortCol: SortCol
  sortAsc: boolean
  onSort: (col: SortCol) => void
  showGain: boolean
  displayMode: 'totals' | 'per_game'
  isPunted: (cat: RankingCategory) => boolean
  columnShown?: (id: string) => boolean
  fantasyAbbrev: (teamId: number) => string
  isMyTeam: (teamId: number) => boolean
  /** Trade Analyzer drops a player from the deal. Rankings leaves this off. */
  onRemove?: (player: Player) => void
  onToggleLock?: (player: Player) => void
  /** Shown under the name. Trade uses it for where a player is sent. */
  nameNote?: (player: Player) => ReactNode
}

const fmt = (n: number, decimals = 2) => n.toFixed(decimals)
const everyColumn = () => true
const rowKeyOf = (row: RankedRow) => (row.isAverage ? 'avg' : playerRankKey(row.ranked.player))

export function RankingsTable({
  rows,
  categories,
  rawColumns = categories,
  sortCol,
  sortAsc,
  onSort,
  showGain,
  displayMode,
  isPunted,
  columnShown = everyColumn,
  fantasyAbbrev,
  isMyTeam,
  onRemove,
  onToggleLock,
  nameNote,
}: RankingsTableProps) {
  const minutesLabel = displayMode === 'totals' ? 'MIN' : 'MPG'
  const columnCount = 2 + (showGain ? ['gain', 'gainZ'] : []).concat('totalZ', 'fantasy', 'team', 'pos', 'min', 'gp').filter(columnShown).length
    + rawColumns.filter(cat => columnShown(`${cat}_raw`)).length + categories.filter(cat => columnShown(cat)).length

  const texts = useMemo(() => rankingTexts(categories, displayMode, fantasyAbbrev, rawColumns), [categories, displayMode, fantasyAbbrev, rawColumns])
  const view = useRowWindow(rows, { rowKey: rowKeyOf, texts })
  // Everything a row shows besides its player.
  const shown = [categories, rawColumns, showGain, displayMode, isPunted, columnShown, fantasyAbbrev, isMyTeam, onRemove, onToggleLock, nameNote]
  const row = ({ ranked, rank, gain, gainZ, isAverage, noStats, unscored, locked }: RankedRow, extra?: object) => (
    <tr
      {...extra}
      className={`group border-b border-line-soft hover:bg-sunken${ranked.player.team_id !== 0 && isMyTeam(ranked.player.team_id) ? ' mr-me' : ''}`}
    >
      <td className="sticky left-0 z-10 w-11 min-w-11 max-w-11 px-1 py-1.5 sm:py-2 text-muted text-center font-mono text-xs bg-surface group-hover:bg-sunken">{isAverage ? '' : rank ?? '—'}</td>
      {showGain && columnShown('gain') && (
        <td className={`text-center font-mono text-xs ${gain == null || gain === 0 ? 'text-faint' : gain > 0 ? 'text-success' : 'text-danger'}`}>
          {formatGain(gain ?? null)}
        </td>
      )}
      {columnShown('totalZ') && (
        <td className="text-center font-semibold text-link text-xs sm:text-sm">{unscored ? '—' : fmt(ranked.totalZ)}</td>
      )}
      {showGain && columnShown('gainZ') && (
        <td className={`text-center font-mono text-xs ${gainZ == null || gainZ === 0 ? 'text-faint' : gainZ > 0 ? 'text-success' : 'text-danger'}`}>
          {formatGain(gainZ ?? null, 2)}
        </td>
      )}
      <th scope="row" className="ui-row-name font-medium text-ink whitespace-nowrap text-xs sm:text-sm sticky left-11 z-10 bg-surface group-hover:bg-sunken border-r border-line">
        <span className={`inline-flex flex-col items-start gap-0.5 max-w-full${onToggleLock ? ' w-full' : ''}`}>
          <span className={`inline-flex items-center gap-1.5 max-w-full${onToggleLock ? ' pr-locked-name' : ''}`}>
          {isAverage ? <span className="font-semibold">Avg</span> : <PlayerNameLink name={ranked.player.player_name} playerId={ranked.player.player_id} />}
          {!isAverage && onToggleLock && (
            <RankingRowLock name={ranked.player.player_name} locked={locked} onToggle={() => onToggleLock(ranked.player)} />
          )}
          {!isAverage && onRemove && (
            <button
              type="button"
              aria-label={`Remove ${ranked.player.player_name}`}
              title="Remove player"
              onClick={() => onRemove(ranked.player)}
              className="shrink-0 inline-flex h-5 w-5 items-center justify-center rounded text-faint hover:bg-tint-red hover:text-danger"
            >
              ×
            </button>
          )}
          </span>
          {onToggleLock && <RankingLockNote locked={locked} noStats={noStats} />}
          {!isAverage && nameNote?.(ranked.player)}
        </span>
      </th>
      {columnShown('fantasy') && (
        <td
          className={`px-1.5 sm:px-2 py-1.5 sm:py-2 text-xs font-medium whitespace-nowrap ${ranked.player.team_id === 0 ? 'text-faint' : 'text-ink-3'}`}
          title={isAverage || noStats || ranked.player.team_id !== 0 ? (ranked.player.fantasy_team_name ?? undefined) : 'Free agent'}
        >
          {isAverage || noStats ? '—' : fantasyAbbrev(ranked.player.team_id)}
        </td>
      )}
      {columnShown('team') && (
        <td className="hidden sm:table-cell text-muted text-xs">{ranked.player.pro_team}</td>
      )}
      {columnShown('pos') && (
        <td className="hidden sm:table-cell px-2 py-2 text-muted text-xs whitespace-nowrap">{ranked.player.positions.join(', ')}</td>
      )}
      {columnShown('min') && (
        <td className="text-right text-ink-3 text-xs sm:text-sm">{!noStats && ranked.player.stats.gp > 0 ? fmt(minutesValue(ranked, displayMode), displayMode === 'totals' ? 0 : 1) : '—'}</td>
      )}
      {rawColumns.filter(cat => columnShown(`${cat}_raw`)).map(cat => (
        <td key={`raw-${cat}`} className="text-right text-ink-3 text-xs sm:text-sm">
          {noStats ? '—' : rawStatText(ranked.player, cat, displayMode)}
        </td>
      ))}
      {columnShown('gp') && (
        <td className="text-right text-ink-3 text-xs sm:text-sm">{noStats ? '—' : ranked.player.stats.gp}</td>
      )}
      {categories.filter(cat => columnShown(cat)).map(cat => (
        <td key={`z-${cat}`} className={`text-right font-mono text-xs ${unscored ? 'text-faint' : isPunted(cat) ? 'text-ghost' : ranked.zScores[cat] >= 0 ? 'text-success' : 'text-danger'}`}>
          {unscored ? '—' : fmt(ranked.zScores[cat])}
        </td>
      ))}
    </tr>
  )

  return (
    <Table aria-label="Player rankings" size="dense" head="own" className="w-full text-sm" boxClassName="pr-rankings scroll-mt-20 bg-surface rounded-xl shadow overflow-auto max-h-[70vh]" {...view.tableProps}>
      <thead className="sticky top-0 z-20 bg-sunken">
        <tr className="border-b border-line bg-sunken">
          <Th col="rank" label="#" sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} className="sticky left-0 z-30 !w-11 !min-w-11 !max-w-11 !px-1 bg-sunken" />
          {showGain && columnShown('gain') && (
            <Th col="gain" label="Gain #" sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} title="Places moved versus equal weights. Positive is a better rank." />
          )}
          {columnShown('totalZ') && (
            <Th col="totalZ" label="Z" sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} tip={METRIC_GLOSSARY.totalZ} />
          )}
          {showGain && columnShown('gainZ') && (
            <Th col="gainZ" label="Gain Z" sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} title="Z-score change versus equal weights. Positive is a higher total Z." />
          )}
          <th scope="col" className="py-2 text-left text-xs font-semibold text-muted sticky left-11 z-30 bg-sunken border-r border-line">Player</th>
          {columnShown('fantasy') && (
            <th scope="col" className="px-1.5 sm:px-2 py-2 text-left text-xs font-semibold text-muted whitespace-nowrap" title="Fantasy team">Fantasy</th>
          )}
          {columnShown('team') && (
            <th scope="col" className="hidden sm:table-cell text-left text-xs font-semibold text-muted">Team</th>
          )}
          {columnShown('pos') && (
            <th scope="col" className="hidden sm:table-cell px-2 py-2 text-left text-xs font-semibold text-muted whitespace-nowrap">Pos</th>
          )}
          {columnShown('min') && (
            <Th col="min" label={minutesLabel} sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} />
          )}
          {rawColumns.filter(cat => columnShown(`${cat}_raw`)).map(cat => (
            <Th key={`raw-${cat}`} col={`${cat}_raw` as SortCol} label={CATEGORY_LABELS[cat] ?? cat} sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} punted={isPunted(cat)} />
          ))}
          {columnShown('gp') && (
            <Th col="gp" label="GP" sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} />
          )}
          {categories.filter(cat => columnShown(cat)).map(cat => (
            <Th key={`z-${cat}`} col={cat} label={`${CATEGORY_LABELS[cat] ?? cat}_z`} sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} punted={isPunted(cat)} />
          ))}
        </tr>
      </thead>
      <tbody {...view.bodyProps}>
        {view.parts.map(part => (
          'index' in part
            ? <MemoRow key={rowKeyOf(rows[part.index])} draw={() => row(rows[part.index], view.rowProps(part.index))} deps={[rows[part.index], part.index, view.rowProps(part.index)?.['aria-rowindex'], ...shown]} />
            : <RowGap key={part.id} height={part.space} row={part.row} colSpan={columnCount} />
        ))}
        {view.samples.map(i => (
          <Fragment key={`sample-${rowKeyOf(rows[i])}`}>
            <MemoRow draw={() => row(rows[i], { 'aria-hidden': true, 'data-gap': 'true', style: { visibility: 'collapse' } })} deps={[rows[i], ...shown]} />
          </Fragment>
        ))}
      </tbody>
    </Table>
  )
}

function Th({ col, label, sortCol, sortAsc, onSort, punted, className = '', tip, title }: {
  col: SortCol
  label: string
  sortCol: SortCol
  sortAsc: boolean
  onSort: (col: SortCol) => void
  punted?: boolean
  className?: string
  tip?: MetricInfo
  title?: string
}) {
  const active = sortCol === col
  const dir = active ? (sortAsc ? 'asc' : 'desc') : null
  return (
    <th
      scope="col"
      aria-sort={ariaSort(dir)}
      className={`px-1.5 py-2 sm:px-3 text-right text-xs font-semibold select-none whitespace-nowrap ${punted ? 'text-ghost' : active ? 'text-link' : 'text-muted hover:text-ink-3'} ${className}`}
    >
      <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
        <SortButton dir={dir} onClick={() => onSort(col)} title={title} aria-label={col === 'rank' ? 'Rank' : undefined} className="cursor-pointer">
          {label}{active && <span aria-hidden="true">{sortAsc ? ' ↑' : ' ↓'}</span>}
        </SortButton>
        {tip && <InfoTip title={tip.title} body={tip.body} formula={tip.formula} />}
      </span>
    </th>
  )
}
