import PlayerNameLink from '../PlayerNameLink'
import { CATEGORY_LABELS, type RankedPlayer, type RankingCategory } from '../../utils/playerRankings'
import type { Column } from '../../ui'
import type { ReactNode } from 'react'
import type { Player } from '../../types/api'
import type { RankedRow } from './rankingsTableShared'
import { RankingLockNote, RankingRowLock } from './RankingsLockControls'

export interface RankingsColumnInput {
  showGain?: boolean
  displayMode: 'totals' | 'per_game'
  categories: RankingCategory[]
  /** The stat columns, when there are more than the categories (see withShotVolume). */
  rawColumns?: RankingCategory[]
  isPunted: (cat: RankingCategory) => boolean
  fantasyAbbrev: (teamId: number) => string
  minutesText: (r: RankedPlayer) => string
  rawText: (r: RankedPlayer, cat: RankingCategory) => string
  hiddenColumns?: ReadonlySet<string>
  onRemove?: (player: Player) => void
  onToggleLock?: (player: Player) => void
  nameNote?: (player: Player) => ReactNode
}

const label = (cat: RankingCategory) => CATEGORY_LABELS[cat] ?? cat

/** The phone rankings columns. Trade Analyzer uses the same list for its selected players. */
export function buildRankingsMobileColumns(p: RankingsColumnInput): Column<RankedRow>[] {
  const shown = (key: string) => !p.hiddenColumns?.has(key)
  const allColumns: Column<RankedRow>[] = [
    { key: 'rank', header: '#', sortable: true, firstDir: 'asc', className: 'mr-pr-pin-rank', cell: (r) => r.isAverage ? null : <span className="mr-meta">{r.rank ?? '—'}</span> },
    ...(p.showGain ? [{
      key: 'gain',
      header: 'Gain #',
      headerLabel: 'Places moved versus equal weights',
      sortable: true,
      cell: (row: RankedRow) => {
        const gain = row.gain ?? null
        const cls = gain == null || gain === 0 ? 'mr-meta' : gain > 0 ? 'mr-pr-up' : 'mr-pr-down'
        const text = gain == null ? '—' : gain > 0 ? `+${gain}` : String(gain)
        return <span className={cls}>{text}</span>
      },
    } satisfies Column<RankedRow>] : []),
    { key: 'totalZ', header: 'Z', headerLabel: 'Total Z-score', sortable: true, className: 'mr-pr-z', cell: ({ ranked, unscored }) => unscored ? '—' : ranked.totalZ.toFixed(2) },
    ...(p.showGain ? [{
      key: 'gainZ',
      header: 'Gain Z',
      headerLabel: 'Z-score change versus equal weights',
      sortable: true,
      cell: (row: RankedRow) => {
        const gain = row.gainZ ?? null
        const cls = gain == null || gain === 0 ? 'mr-meta' : gain > 0 ? 'mr-pr-up' : 'mr-pr-down'
        const text = gain == null ? '—' : gain > 0 ? `+${gain.toFixed(2)}` : gain < 0 ? `-${Math.abs(gain).toFixed(2)}` : '0.00'
        return <span className={cls}>{text}</span>
      },
    } satisfies Column<RankedRow>] : []),
    {
      key: 'player',
      header: 'PLAYER',
      className: 'mr-pr-pin-name',
      align: 'left',
      // A long name wraps (three lines at most) inside the pinned cell, so it and the × never run into the next column.
      cell: (row) => (
        <span className="mr-pr-namecell">
          <span className="mr-pr-nameline">
          {row.isAverage ? <b>Avg</b> : <PlayerNameLink name={row.ranked.player.player_name} playerId={row.ranked.player.player_id} className="mr-pr-name" />}
          {!row.isAverage && p.onToggleLock && (
            <RankingRowLock name={row.ranked.player.player_name} locked={row.locked} onToggle={() => p.onToggleLock?.(row.ranked.player)} />
          )}
          {!row.isAverage && p.onRemove && (
            <button
              type="button"
              aria-label={`Remove ${row.ranked.player.player_name}`}
              onClick={() => p.onRemove?.(row.ranked.player)}
              className="mr-trade-x"
            >
              ×
            </button>
          )}
          </span>
          {p.onToggleLock && <RankingLockNote locked={row.locked} noStats={row.noStats} />}
          {!row.isAverage && p.nameNote?.(row.ranked.player)}
        </span>
      ),
    },
    {
      key: 'fantasy',
      header: 'FANTASY',
      align: 'left',
      cell: (row) => {
        if (row.isAverage || row.noStats) return <span className="mr-meta">—</span>
        const fa = row.ranked.player.team_id === 0
        return (
          <span className={fa ? 'mr-meta' : undefined} title={fa ? 'Free agent' : (row.ranked.player.fantasy_team_name ?? undefined)}>
            {p.fantasyAbbrev(row.ranked.player.team_id)}
          </span>
        )
      },
    },
    { key: 'team', header: 'TEAM', align: 'left', cell: ({ ranked }) => <span className="mr-meta">{ranked.player.pro_team}</span> },
    { key: 'pos', header: 'POS', align: 'left', cell: ({ ranked }) => <span className="mr-meta">{ranked.player.positions.join(', ')}</span> },
    { key: 'min', header: p.displayMode === 'totals' ? 'MIN' : 'MPG', sortable: true, cell: ({ ranked, noStats }) => noStats ? '—' : p.minutesText(ranked) },
    ...(p.rawColumns ?? p.categories).map<Column<RankedRow>>((cat) => ({
      key: `${cat}_raw`,
      header: <span className={p.isPunted(cat) ? 'mr-pr-punted' : undefined}>{label(cat)}</span>,
      headerLabel: label(cat),
      sortable: true,
      cell: ({ ranked, noStats }) => noStats ? '—' : p.rawText(ranked, cat),
    })),
    { key: 'gp', header: 'GP', sortable: true, cell: ({ ranked, noStats }) => noStats ? '—' : ranked.player.stats.gp },
    ...p.categories.map<Column<RankedRow>>((cat) => ({
      key: cat,
      header: <span className={p.isPunted(cat) ? 'mr-pr-punted' : undefined}>{`${label(cat)}_z`}</span>,
      headerLabel: `${label(cat)} z-score`,
      sortable: true,
      cell: ({ ranked, unscored }) => {
        if (unscored) return <span className="mr-meta">—</span>
        const z = ranked.zScores[cat]
        const cls = p.isPunted(cat) ? 'mr-pr-punted' : z >= 0 ? 'mr-pr-up' : 'mr-pr-down'
        return <span className={cls}>{z.toFixed(2)}</span>
      },
    })),
  ]
  return allColumns.filter(column => column.key === 'rank' || column.key === 'player' || shown(column.key))
}
