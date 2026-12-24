import { useMemo, useState } from 'react'
import type { Player, PlayerStatKey, Team } from '../../../types/api'
import { useMyTeam } from '../../../context/MyTeamContext'
import { useMobileRedesign } from '../../../mobile/flag'
import { DataTable, Segmented, Heading, Button } from '../../../ui'
import { RankingsTable } from '../../../components/playerRankings/RankingsTable'
import { HideColumns } from '../../../components/playerRankings/HideColumns'
import { rankingColumnGroups, setColumnsHidden } from '../../../components/playerRankings/rankingColumns'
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
  CATEGORY_LABELS,
  PERCENTAGE_CATEGORIES,
  getRawValue,
  type RankedPlayer,
  type RankingCategory,
} from '../../../utils/playerRankings'
import { usePersistedState } from '../../../hooks/usePersistedState'
import type { PlayerValueLookup } from '../utils/playerValues'
import { samePlayer } from '../utils/tradeShare'
import '../../../mobile/pages/playerRankings/playerRankings.css'

export interface TradeSelectedSide {
  id: string
  title: string
  players: Player[]
  onRemove: (player: Player) => void
}

type Layout = 'rank' | 'teams' | 'receiving'

const fmt = (n: number, decimals = 1) => n.toFixed(decimals)
const fmtPct = (n: number) => `${(n * 100).toFixed(1)}%`

const mean = (nums: number[]) => nums.reduce((sum, n) => sum + n, 0) / nums.length

function meanOrNull(nums: (number | null | undefined)[]): number | null {
  const values = nums.filter((n): n is number => n != null)
  return values.length ? mean(values) : null
}

/** Combined FG% or FT%: every make over every attempt, not the mean of the rates. */
function shootingRate(rows: RankedRow[], made: PlayerStatKey, attempts: PlayerStatKey): number {
  let makes = 0
  let shots = 0
  for (const row of rows) {
    makes += Number(row.ranked.player.stats[made] ?? 0)
    shots += Number(row.ranked.player.stats[attempts] ?? 0)
  }
  return shots > 0 ? makes / shots : 0
}

/** Mean of the rows already on screen, pinned under a grouped table. */
function averageRow(rows: RankedRow[], categories: RankingCategory[]): RankedRow {
  const perGame = (player: Player, field: PlayerStatKey) => {
    const raw = Number(player.stats[field] ?? 0)
    return raw / Math.max(player.stats.gp, 1)
  }
  const base = rows[0].ranked.player
  const gp = Math.round(mean(rows.map(row => row.ranked.player.stats.gp)) * 10) / 10
  const scaled = (perGameValue: number) => perGameValue * Math.max(gp, 1)
  const fgRate = shootingRate(rows, 'fgm', 'fga')
  const ftRate = shootingRate(rows, 'ftm', 'fta')
  const stats: Record<string, number> = {}
  for (const cat of categories) {
    if (cat === 'FG%') stats[cat] = fgRate
    else if (cat === 'FT%') stats[cat] = ftRate
    else stats[cat] = scaled(mean(rows.map(row => getRawValue(row.ranked.player, cat, 'per_game'))))
  }
  const zKeys = Object.keys(rows[0].ranked.zScores) as RankingCategory[]
  return {
    isAverage: true,
    rank: null,
    gain: meanOrNull(rows.map(row => row.gain)),
    gainZ: meanOrNull(rows.map(row => row.gainZ)),
    ranked: {
      totalZ: mean(rows.map(row => row.ranked.totalZ)),
      zScores: Object.fromEntries(zKeys.map(cat => [cat, mean(rows.map(row => row.ranked.zScores[cat] ?? 0))])) as RankedPlayer['zScores'],
      player: {
        ...base,
        player_name: 'Average',
        player_id: null,
        team_id: 0,
        pro_team: '',
        positions: [],
        stats: {
          ...base.stats,
          gp,
          pts: scaled(mean(rows.map(row => perGame(row.ranked.player, 'pts')))),
          reb: scaled(mean(rows.map(row => perGame(row.ranked.player, 'reb')))),
          ast: scaled(mean(rows.map(row => perGame(row.ranked.player, 'ast')))),
          stl: scaled(mean(rows.map(row => perGame(row.ranked.player, 'stl')))),
          blk: scaled(mean(rows.map(row => perGame(row.ranked.player, 'blk')))),
          three_pm: scaled(mean(rows.map(row => perGame(row.ranked.player, 'three_pm')))),
          minutes: scaled(mean(rows.map(row => perGame(row.ranked.player, 'minutes')))),
          fgm: scaled(mean(rows.map(row => perGame(row.ranked.player, 'fgm')))),
          fga: scaled(mean(rows.map(row => perGame(row.ranked.player, 'fga')))),
          ftm: scaled(mean(rows.map(row => perGame(row.ranked.player, 'ftm')))),
          fta: scaled(mean(rows.map(row => perGame(row.ranked.player, 'fta')))),
          fg_percentage: fgRate,
          ft_percentage: ftRate,
          stats,
        },
      },
    },
  }
}

/**
 * Selected trade players, laid out as the Player Rankings table.
 * By rank is one list. By team is who is leaving. By receiving team is who arrives.
 */
export function TradeSelectedBoard({
  sides,
  receivingSides,
  categories,
  weights,
  playerValue,
  equalPlayerValue,
  rankedByKey,
  equalRankedByKey,
  teams,
  weightsAdjusted,
  destinationLabel,
  onEditDestination,
  labels,
  heading = 'Selected players',
}: {
  sides: TradeSelectedSide[]
  /** Players each team is getting. Omitted outside team trades. */
  receivingSides?: TradeSelectedSide[]
  categories: RankingCategory[]
  weights: Record<string, number>
  playerValue?: PlayerValueLookup
  equalPlayerValue?: PlayerValueLookup
  rankedByKey: Map<string, RankedPlayer>
  equalRankedByKey: Map<string, RankedPlayer>
  teams: Team[]
  weightsAdjusted: boolean
  destinationLabel?: (player: Player) => string | null
  onEditDestination?: (player: Player) => void
  /** Names of the three layouts; default By rank / By team / By receiving team. */
  labels?: Partial<Record<Layout, string>>
  /** The heading over the table; null leaves it out (the tab already names it). */
  heading?: string | null
}) {
  const mobile = useMobileRedesign()
  // Where the player is sent. Every layout shows it, and tapping it moves the player to another team.
  const nameNote = destinationLabel && !onEditDestination
    ? (player: Player) => {
      const label = destinationLabel(player)
      if (!label) return null
      return (
        <span className={mobile ? 'mr-trade-move' : 'inline-flex max-w-full items-center rounded-full bg-sunken-2 px-2 py-0.5 text-3xs font-medium text-ink-4'}>
          <span className={mobile ? 'mr-trade-move-label' : 'min-w-0 truncate'}>{label}</span>
        </span>
      )
    }
    : destinationLabel && onEditDestination
    ? (player: Player) => {
      const label = destinationLabel(player)
      if (!label) return null
      const props = {
        onClick: () => onEditDestination(player),
        'aria-label': `Move ${player.player_name}, now going to ${label}`,
        title: 'Move to another team',
      }
      const text = (
        <>
          <span aria-hidden="true">→</span>
          <span className={mobile ? 'mr-trade-move-label' : 'min-w-0 truncate'}>{label}</span>
          <span aria-hidden="true">▾</span>
        </>
      )
      if (mobile) return <button type="button" className="mr-trade-move" {...props}>{text}</button>
      return (
        <Button variant="ghost" size="bare" className="inline-flex max-w-full items-center gap-1 rounded-full bg-sunken-2 px-2 py-0.5 text-3xs font-medium text-ink-4 hover:bg-track-2" {...props}>
          {text}
        </Button>
      )
    }
    : undefined
  const { isMyTeam } = useMyTeam()
  const [hiddenColumns, setHiddenColumns] = usePersistedState<string[]>('trade.hiddenColumns', [])
  const hiddenColumnSet = useMemo(() => new Set(hiddenColumns), [hiddenColumns])
  const toggleColumn = (id: string) => {
    setHiddenColumns(current => current.includes(id) ? current.filter(column => column !== id) : [...current, id])
  }
  const [layout, setLayout] = useState<Layout>('rank')
  const shown: Layout = layout === 'receiving' && !receivingSides ? 'rank' : layout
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

  const withAverage = (rows: RankedRow[]) => (rows.length > 0 ? [...rows, averageRow(rows, categories)] : rows)
  const groups = shown === 'teams'
    ? occupied.map(side => ({ title: side.title, rows: withAverage(rowsFor(side.players)) }))
    : shown === 'receiving'
      ? (receivingSides ?? []).filter(side => side.players.length > 0).map(side => ({ title: side.title, rows: withAverage(rowsFor(side.players)) }))
      : [{ title: '', rows: rowsFor(occupied.flatMap(side => side.players)) }]

  const options: { value: Layout; label: string }[] = [
    { value: 'rank', label: labels?.rank ?? 'By rank' },
    { value: 'teams', label: labels?.teams ?? 'By team' },
    ...(receivingSides ? [{ value: 'receiving' as const, label: labels?.receiving ?? 'By receiving team' }] : []),
  ]

  const toggle = mobile ? (
    <Segmented
      label="Selected players"
      value={shown}
      onChange={setLayout}
      options={options}
    />
  ) : (
    <div className="mr-seg mr-sm mr-fit" role="group" aria-label="Selected players">
      {options.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          className="mr-seg-btn"
          aria-pressed={shown === value}
          onClick={() => setLayout(value)}
        >
          {label}
        </button>
      ))}
    </div>
  )

  const columnShown = (id: string) => !hiddenColumnSet.has(id)
  const columnGroups = rankingColumnGroups({
    categories,
    label: cat => CATEGORY_LABELS[cat] ?? cat,
    minutesLabel: 'MPG',
    showGain: weightsAdjusted,
  })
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
        nameNote,
        hiddenColumns: hiddenColumnSet,
      })}
      rows={rows}
      rowKey={({ ranked, isAverage }) => isAverage ? 'avg' : `${ranked.player.player_name}-${ranked.player.team_id}`}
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
      nameNote={nameNote}
      columnShown={columnShown}
    />
  )

  return (
    <section className={mobile ? 'mr-trade-board' : 'mb-4'} aria-label="Selected players">
      <HideColumns
        groups={columnGroups}
        hidden={hiddenColumnSet}
        onToggle={toggleColumn}
        onSetHidden={(ids, hide) => setHiddenColumns(current => setColumnsHidden(current, ids, hide))}
        onShowAll={() => setHiddenColumns([])}
      />
      <div className={mobile ? 'mr-trade-board-head' : 'mb-2 mt-3 flex items-center justify-between gap-3'}>
        {heading != null && (mobile
          ? <h2 className="mr-h2">{heading}</h2>
          : <Heading size="small" className="font-semibold text-ink-2">{heading}</Heading>)}
        {toggle}
      </div>
      <div className={mobile ? 'mr-trade-board-tables' : 'space-y-4'}>
        {groups.map(group => (
          <div key={group.title || 'all'}>
            {group.title && (
              <h3 className={mobile ? 'mr-trade-h3' : 'mb-1 text-xs font-semibold text-ink-4'}>{group.title}</h3>
            )}
            {table(group.rows)}
          </div>
        ))}
        {shown === 'receiving' && groups.length === 0 && (
          <p className={mobile ? 'mr-meta' : 'text-xs text-muted'}>No players are coming in yet.</p>
        )}
      </div>
      {!mobile && (
      <p className="mt-1 text-2xs text-muted">
        Per game, ranked among every player{weightsAdjusted ? '. Gain is versus every category at 1' : ''}.
      </p>
      )}
    </section>
  )
}
