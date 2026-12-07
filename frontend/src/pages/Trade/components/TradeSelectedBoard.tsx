import { useMemo, useState } from 'react'
import type { Player, Team } from '../../../types/api'
import { useMyTeam } from '../../../context/MyTeamContext'
import { useMobileRedesign } from '../../../mobile/flag'
import { DataTable, Segmented } from '../../../mobile/ui'
import { RankingsTable } from '../../../components/playerRankings/RankingsTable'
import { buildRankingsMobileColumns } from '../../../components/playerRankings/rankingsMobileColumns'
import {
  fantasyTeamAbbrev,
  lookupRanked,
  minutesValue,
  sortRankedRows,
  type RankedRow,
  type SortCol,
} from '../../../components/playerRankings/rankingsTableShared'
import {
  PERCENTAGE_CATEGORIES,
  getRawValue,
  type RankedPlayer,
  type RankingCategory,
} from '../../../utils/playerRankings'
import type { PlayerValueLookup } from '../utils/playerValues'
import { samePlayer } from '../utils/tradeShare'
import '../../../mobile/pages/playerRankings/playerRankings.css'

export interface TradeSelectedSide {
  id: string
  title: string
  players: Player[]
  onRemove: (player: Player) => void
}

type Layout = 'rankings' | 'teams'

const fmt = (n: number, decimals = 1) => n.toFixed(decimals)
const fmtPct = (n: number) => `${(n * 100).toFixed(1)}%`

/**
 * Selected trade players, laid out as the Player Rankings table.
 * Rankings is one list in rank order. By team is one table per side.
 */
export function TradeSelectedBoard({
  sides,
  categories,
  weights,
  playerValue,
  equalPlayerValue,
  rankedByKey,
  equalRankedByKey,
  teams,
  weightsAdjusted,
}: {
  sides: TradeSelectedSide[]
  categories: RankingCategory[]
  weights: Record<string, number>
  playerValue?: PlayerValueLookup
  equalPlayerValue?: PlayerValueLookup
  rankedByKey: Map<string, RankedPlayer>
  equalRankedByKey: Map<string, RankedPlayer>
  teams: Team[]
  weightsAdjusted: boolean
}) {
  const mobile = useMobileRedesign()
  const { isMyTeam } = useMyTeam()
  const [layout, setLayout] = useState<Layout>('rankings')
  const [sortCol, setSortCol] = useState<SortCol>('rank')
  const [sortAsc, setSortAsc] = useState(true)

  const abbrevById = useMemo(() => {
    const map = new Map<number, string>()
    for (const team of teams) {
      if (team.abbrev) map.set(team.team_id, team.abbrev)
    }
    return map
  }, [teams])

  const occupied = sides.filter(side => side.players.length > 0)
  const rowsFor = (players: Player[]) => {
    const rows: RankedRow[] = []
    for (const player of players) {
      const ranked = lookupRanked(rankedByKey, player)
      const value = playerValue?.(player)
      if (!ranked || !value) continue
      const equalRanked = lookupRanked(equalRankedByKey, player)
      const equalValue = equalPlayerValue?.(player)
      rows.push({
        ranked,
        rank: value.rank,
        gain: weightsAdjusted && equalValue ? equalValue.rank - value.rank : null,
        gainZ: weightsAdjusted && equalRanked ? ranked.totalZ - equalRanked.totalZ : null,
      })
    }
    return sortRankedRows(rows, sortCol, sortAsc, 'per_game')
  }

  const removeFor = (player: Player) => {
    const side = sides.find(item => item.players.some(selected => samePlayer(selected, player)))
    const original = side?.players.find(selected => samePlayer(selected, player))
    if (side && original) side.onRemove(original)
  }

  if (occupied.length === 0) return null

  const isPunted = (cat: RankingCategory) => (weights[cat] ?? 1) === 0
  const fantasyAbbrev = (teamId: number) => fantasyTeamAbbrev(teamId, abbrevById)
  const minutesText = (ranked: RankedPlayer) =>
    ranked.player.stats.gp > 0 ? fmt(minutesValue(ranked, 'per_game'), 1) : '—'
  const rawText = (ranked: RankedPlayer, cat: RankingCategory) => {
    const val = getRawValue(ranked.player, cat, 'per_game')
    return PERCENTAGE_CATEGORIES.has(cat) ? fmtPct(val) : fmt(val, 1)
  }
  const onSort = (col: SortCol) => {
    if (col === sortCol) setSortAsc(asc => !asc)
    else { setSortCol(col); setSortAsc(col === 'rank') }
  }

  const groups = layout === 'teams'
    ? occupied.map(side => ({ title: side.title, rows: rowsFor(side.players) }))
    : [{ title: '', rows: rowsFor(occupied.flatMap(side => side.players)) }]

  const toggle = mobile ? (
    <Segmented
      label="Selected players"
      value={layout}
      onChange={setLayout}
      options={[{ value: 'rankings', label: 'Rankings' }, { value: 'teams', label: 'By team' }]}
    />
  ) : (
    <div className="mr-seg mr-sm mr-fit" role="group" aria-label="Selected players">
      {([['rankings', 'Rankings'], ['teams', 'By team']] as const).map(([value, label]) => (
        <button
          key={value}
          type="button"
          className="mr-seg-btn"
          aria-pressed={layout === value}
          onClick={() => setLayout(value)}
        >
          {label}
        </button>
      ))}
    </div>
  )

  const table = (rows: RankedRow[]) => mobile ? (
    <DataTable
      caption="Selected players"
      className="mr-pr-table"
      columns={buildRankingsMobileColumns({
        showGain: weightsAdjusted,
        displayMode: 'per_game',
        categories,
        isPunted,
        fantasyAbbrev,
        minutesText,
        rawText,
        onRemove: removeFor,
      })}
      rows={rows}
      rowKey={({ ranked }) => `${ranked.player.player_name}-${ranked.player.team_id}`}
      sort={{ key: sortCol, dir: sortAsc ? 'asc' : 'desc' }}
      onSortChange={(next) => {
        setSortCol(next.key as SortCol)
        setSortAsc(next.dir === 'asc')
      }}
      isHighlighted={({ ranked }) => ranked.player.team_id !== 0 && isMyTeam(ranked.player.team_id)}
    />
  ) : (
    <RankingsTable
      rows={rows}
      categories={categories}
      sortCol={sortCol}
      sortAsc={sortAsc}
      onSort={onSort}
      showGain={weightsAdjusted}
      displayMode="per_game"
      isPunted={isPunted}
      fantasyAbbrev={fantasyAbbrev}
      isMyTeam={isMyTeam}
      onRemove={removeFor}
    />
  )

  return (
    <section className={mobile ? 'mr-trade-board' : 'mb-4'} aria-label="Selected players">
      <div className={mobile ? 'mr-trade-board-head' : 'mb-2 flex items-center justify-between gap-3'}>
        <h2 className={mobile ? 'mr-h2' : 'text-sm font-semibold text-gray-800 dark:text-gray-100'}>Selected players</h2>
        {toggle}
      </div>
      <div className={mobile ? 'mr-trade-board-tables' : 'space-y-4'}>
        {groups.map(group => (
          <div key={group.title || 'all'}>
            {group.title && (
              <h3 className={mobile ? 'mr-trade-h3' : 'mb-1 text-xs font-semibold text-gray-600 dark:text-gray-300'}>{group.title}</h3>
            )}
            {table(group.rows)}
          </div>
        ))}
      </div>
      {!mobile && (
      <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
        Per game, ranked among every player{weightsAdjusted ? '. Gain is versus every category at 1' : ''}.
      </p>
      )}
    </section>
  )
}
