import type { ReactNode } from 'react'
import PlayerNameLink from '../PlayerNameLink'
import InfoTip from '../InfoTip'
import { METRIC_GLOSSARY, type MetricInfo } from '../../constants/metricGlossary'
import {
  CATEGORY_LABELS,
  PERCENTAGE_CATEGORIES,
  getRawValue,
  type RankingCategory,
} from '../../utils/playerRankings'
import type { Player } from '../../types/api'
import { RankingLockNote, RankingRowLock } from './RankingsLockControls'
import {
  formatGain,
  minutesValue,
  playerRankKey,
  type RankedRow,
  type SortCol,
} from './rankingsTableShared'

export interface RankingsTableProps {
  rows: RankedRow[]
  categories: RankingCategory[]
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
const fmtPct = (n: number) => (n * 100).toFixed(1) + '%'

export function RankingsTable({
  rows,
  categories,
  sortCol,
  sortAsc,
  onSort,
  showGain,
  displayMode,
  isPunted,
  columnShown = () => true,
  fantasyAbbrev,
  isMyTeam,
  onRemove,
  onToggleLock,
  nameNote,
}: RankingsTableProps) {
  const minutesLabel = displayMode === 'totals' ? 'MIN' : 'MPG'
  const rawDisplay = (player: Player, cat: RankingCategory) => {
    const val = getRawValue(player, cat, displayMode)
    return PERCENTAGE_CATEGORIES.has(cat) ? fmtPct(val) : fmt(val, 1)
  }

  return (
    <div className="pr-rankings scroll-mt-20 bg-white dark:bg-gray-800 rounded-xl shadow overflow-auto max-h-[70vh]">
      <table className="w-full text-sm">
        <thead className="sticky top-0 z-20 bg-gray-50 dark:bg-gray-900">
          <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
            <Th col="rank" label="#" sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} className="sticky left-0 z-30 !w-11 !min-w-11 !max-w-11 !px-1 bg-gray-50 dark:bg-gray-900" />
            {showGain && columnShown('gain') && (
              <Th col="gain" label="Gain #" sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} title="Places moved versus equal weights. Positive is a better rank." />
            )}
            {columnShown('totalZ') && (
              <Th col="totalZ" label="Z" sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} tip={METRIC_GLOSSARY.totalZ} />
            )}
            {showGain && columnShown('gainZ') && (
              <Th col="gainZ" label="Gain Z" sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} title="Z-score change versus equal weights. Positive is a higher total Z." />
            )}
            <th className="px-1.5 sm:px-3 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 sticky left-11 z-30 bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700">Player</th>
            {columnShown('fantasy') && (
              <th className="px-1.5 sm:px-2 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 whitespace-nowrap" title="Fantasy team">Fantasy</th>
            )}
            {columnShown('team') && (
              <th className="hidden sm:table-cell px-3 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400">Team</th>
            )}
            {columnShown('pos') && (
              <th className="hidden sm:table-cell px-2 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 whitespace-nowrap">Pos</th>
            )}
            {columnShown('min') && (
              <Th col="min" label={minutesLabel} sortCol={sortCol} sortAsc={sortAsc} onSort={onSort} />
            )}
            {categories.filter(cat => columnShown(`${cat}_raw`)).map(cat => (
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
        <tbody>
          {rows.map(({ ranked, rank, gain, gainZ, isAverage, noStats, unscored, locked }) => (
            <tr
              key={isAverage ? 'avg' : playerRankKey(ranked.player)}
              className={`group border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50${ranked.player.team_id !== 0 && isMyTeam(ranked.player.team_id) ? ' mr-me' : ''}`}
            >
              <td className="sticky left-0 z-10 w-11 min-w-11 max-w-11 px-1 py-1.5 sm:py-2 text-gray-500 dark:text-gray-400 text-center font-mono text-xs bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50">{isAverage ? '' : rank ?? '—'}</td>
              {showGain && columnShown('gain') && (
                <td className={`px-1.5 sm:px-3 py-1.5 sm:py-2 text-center font-mono text-xs ${gain == null || gain === 0 ? 'text-gray-400 dark:text-gray-500' : gain > 0 ? 'text-green-600 dark:text-green-400' : 'text-red-500 dark:text-red-400'}`}>
                  {formatGain(gain ?? null)}
                </td>
              )}
              {columnShown('totalZ') && (
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-center font-semibold text-blue-600 dark:text-blue-400 text-xs sm:text-sm">{unscored ? '—' : fmt(ranked.totalZ)}</td>
              )}
              {showGain && columnShown('gainZ') && (
                <td className={`px-1.5 sm:px-3 py-1.5 sm:py-2 text-center font-mono text-xs ${gainZ == null || gainZ === 0 ? 'text-gray-400 dark:text-gray-500' : gainZ > 0 ? 'text-green-600 dark:text-green-400' : 'text-red-500 dark:text-red-400'}`}>
                  {formatGain(gainZ ?? null, 2)}
                </td>
              )}
              <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap text-xs sm:text-sm sticky left-11 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 border-r border-gray-200 dark:border-gray-700">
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
                      className="shrink-0 inline-flex h-5 w-5 items-center justify-center rounded text-gray-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      ×
                    </button>
                  )}
                  </span>
                  {onToggleLock && <RankingLockNote locked={locked} noStats={noStats} />}
                  {!isAverage && nameNote?.(ranked.player)}
                </span>
              </td>
              {columnShown('fantasy') && (
                <td
                  className={`px-1.5 sm:px-2 py-1.5 sm:py-2 text-xs font-medium whitespace-nowrap ${ranked.player.team_id === 0 ? 'text-gray-400 dark:text-gray-500' : 'text-gray-700 dark:text-gray-200'}`}
                  title={isAverage || noStats || ranked.player.team_id !== 0 ? (ranked.player.fantasy_team_name ?? undefined) : 'Free agent'}
                >
                  {isAverage || noStats ? '—' : fantasyAbbrev(ranked.player.team_id)}
                </td>
              )}
              {columnShown('team') && (
                <td className="hidden sm:table-cell px-3 py-2 text-gray-500 dark:text-gray-400 text-xs">{ranked.player.pro_team}</td>
              )}
              {columnShown('pos') && (
                <td className="hidden sm:table-cell px-2 py-2 text-gray-500 dark:text-gray-400 text-xs whitespace-nowrap">{ranked.player.positions.join(', ')}</td>
              )}
              {columnShown('min') && (
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-right text-gray-700 dark:text-gray-300 text-xs sm:text-sm">{!noStats && ranked.player.stats.gp > 0 ? fmt(minutesValue(ranked, displayMode), displayMode === 'totals' ? 0 : 1) : '—'}</td>
              )}
              {categories.filter(cat => columnShown(`${cat}_raw`)).map(cat => (
                <td key={`raw-${cat}`} className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-right text-gray-700 dark:text-gray-300 text-xs sm:text-sm">
                  {noStats ? '—' : rawDisplay(ranked.player, cat)}
                </td>
              ))}
              {columnShown('gp') && (
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-right text-gray-700 dark:text-gray-300 text-xs sm:text-sm">{noStats ? '—' : ranked.player.stats.gp}</td>
              )}
              {categories.filter(cat => columnShown(cat)).map(cat => (
                <td key={`z-${cat}`} className={`px-1.5 sm:px-3 py-1.5 sm:py-2 text-right font-mono text-xs ${unscored ? 'text-gray-400 dark:text-gray-500' : isPunted(cat) ? 'text-gray-300 dark:text-gray-600' : ranked.zScores[cat] >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-500 dark:text-red-400'}`}>
                  {unscored ? '—' : fmt(ranked.zScores[cat])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
  return (
    <th
      scope="col"
      aria-sort={active ? (sortAsc ? 'ascending' : 'descending') : undefined}
      className={`px-1.5 py-2 sm:px-3 text-right text-xs font-semibold select-none whitespace-nowrap ${punted ? 'text-gray-300 dark:text-gray-600' : active ? 'text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'} ${className}`}
    >
      <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
        <span
          onClick={() => onSort(col)}
          tabIndex={0}
          role="button"
          onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onSort(col)}
          title={title}
          className="cursor-pointer"
        >
          {label}{active ? (sortAsc ? ' ↑' : ' ↓') : ''}
        </span>
        {tip && <InfoTip title={tip.title} body={tip.body} formula={tip.formula} />}
      </span>
    </th>
  )
}
