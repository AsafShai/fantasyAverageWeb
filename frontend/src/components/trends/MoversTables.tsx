import { Fragment, useMemo, useState, type ReactNode } from 'react'
import TrendGameLogChart from '../TrendGameLogChart'
import type { CategoryMoverItem, CountingCategory, MinutesMoverItem, UsageRoleItem } from '../../types/api'
import { RowButton } from '../../ui'
import { isGoodChange } from '../../utils/categoryTrends'
import {
  CAT_SORT_VAL, MIN_SORT_VAL, USG_SORT_VAL, filterAndSort, flaggedRows, passesShared,
  type CategoryRow, type Filters,
} from '../../utils/trendsShared'
import { Caret, DeltaPill, PartialMark, RoleBadge, StatusBadge } from './cells'
import { EmptyRow, ExpandRow, OwnerTh, PINNED, PlainTh, PlayerTh, Th, TrendTable, WIDE_ONLY } from './TrendTable'
import { useTrendSort } from './useTrendSort'

interface MoverColumn<R> {
  key: string
  label: string
  title?: string
  /** Dropped on a narrow window. */
  wide?: boolean
  tone?: string
  cell: (row: R) => ReactNode
}

interface Mover {
  player_id: number
  player_name: string
  fantasy_status: string
  low_sample?: boolean
}

/** Minutes, Usage and Categories: one row per player, his chart opens under it. */
function MoversTable<R>({ caption, rows: all, playerOf, sortValues, filters, columns, afterColumns, renderChart }: {
  caption: string
  rows: R[]
  playerOf: (row: R) => Mover & Parameters<typeof passesShared>[0]
  sortValues: Record<string, (row: R) => number | string>
  filters: Filters
  columns: MoverColumn<R>[]
  /** A column that does not sort, before the owner. */
  afterColumns?: { label: string; title: string; cell: (row: R) => ReactNode }
  renderChart: (row: R) => ReactNode
}) {
  const sort = useTrendSort('delta')
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set())
  const toggle = (id: number) => setOpen(prev => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })
  const rows = useMemo(
    () => filterAndSort(all, r => passesShared(playerOf(r), filters), sortValues[sort.col] ?? sortValues.delta, sort.asc),
    [all, playerOf, filters, sortValues, sort.col, sort.asc],
  )
  const colSpan = columns.length + (afterColumns ? 3 : 2)

  return (
    <TrendTable caption={caption}>
      <thead>
        <tr className="border-b border-line bg-sunken">
          <PlayerTh sort={sort} />
          {columns.map(c => <Th key={c.key} col={c.key} label={c.label} title={c.title} sort={sort} className={c.wide ? WIDE_ONLY : ''} />)}
          {afterColumns && <PlainTh label={afterColumns.label} title={afterColumns.title} />}
          <OwnerTh />
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && <EmptyRow colSpan={colSpan} noneQualify={all.length === 0} />}
        {rows.map(row => {
          const player = playerOf(row)
          const isOpen = open.has(player.player_id)
          return (
            <Fragment key={player.player_id}>
              <tr
                onClick={() => toggle(player.player_id)}
                className="group cursor-pointer border-b border-line-soft hover:bg-sunken"
              >
                <th scope="row" className={`ui-row-name ${PINNED} font-medium text-ink whitespace-nowrap bg-surface group-hover:bg-sunken`}>
                  <Caret open={isOpen} />
                  <RowButton aria-expanded={isOpen} onClick={() => toggle(player.player_id)}>{player.player_name}</RowButton>
                  {player.low_sample && <PartialMark />}
                </th>
                {columns.map(c => <td key={c.key} className={`${c.wide ? WIDE_ONLY : ''} ${c.tone ?? 'text-ink-3'}`}>{c.cell(row)}</td>)}
                {afterColumns && <td>{afterColumns.cell(row)}</td>}
                <td><StatusBadge fantasyStatus={player.fantasy_status} /></td>
              </tr>
              {isOpen && <ExpandRow colSpan={colSpan}>{renderChart(row)}</ExpandRow>}
            </Fragment>
          )
        })}
      </tbody>
    </TrendTable>
  )
}

const itself = <R,>(row: R) => row
const mpgChange = (d: number) => `${d >= 0 ? '+' : ''}${d.toFixed(1)}mpg`

export function MinutesTable({ items, filters, windowDays }: { items: MinutesMoverItem[]; filters: Filters; windowDays: number }) {
  return (
    <MoversTable
      caption="Minutes changes"
      rows={items}
      playerOf={itself}
      sortValues={MIN_SORT_VAL}
      filters={filters}
      columns={[
        { key: 'team', label: 'Team', wide: true, tone: 'text-muted', cell: r => r.pro_team },
        { key: 'pos', label: 'Pos', wide: true, tone: 'text-muted', cell: r => r.position },
        { key: 'season', label: 'Season MPG', title: 'Minutes per game, full season', cell: r => r.season_mpg.toFixed(1) },
        { key: 'l5', label: `${windowDays}d MPG`, title: `Minutes per game over the last ${windowDays} days`, cell: r => r.l5_mpg.toFixed(1) },
        { key: 'delta', label: 'Δ MPG vs season', title: `Change: ${windowDays}d MPG minus season MPG`, cell: r => <DeltaPill value={r.delta_mpg} unit="" /> },
        { key: 'gp', label: 'GP', wide: true, cell: r => r.season_gp },
        { key: 'g15', label: `G(${windowDays}d)`, wide: true, cell: r => r.games_last_15d },
      ]}
      renderChart={r => <TrendGameLogChart playerId={r.player_id} playerName={r.player_name} mode="minutes" windowDays={windowDays} />}
    />
  )
}

export function UsageTable({ items, filters, windowDays }: { items: UsageRoleItem[]; filters: Filters; windowDays: number }) {
  return (
    <div>
      <p className="text-xs text-muted mb-2">
        <b>Role ↑/↓</b> = minutes AND usage moved together (≥4 MPG and ≥2pp usage). <b>Minutes ↑/↓</b> = minutes moved, usage didn't.{' '}
        <b>Usage ↑/↓</b> = usage moved on flat minutes. Δ USG / Δ MPG columns show the raw numbers behind each label. Click any row for the game-by-game chart.
      </p>
      <MoversTable
        caption="Usage changes"
        rows={items}
        playerOf={itself}
        sortValues={USG_SORT_VAL}
        filters={filters}
        columns={[
          { key: 'team', label: 'Team', wide: true, tone: 'text-muted', cell: r => r.pro_team },
          { key: 'season', label: 'Season USG%', title: 'Usage rate (% of team plays used by this player while on court), full season', cell: r => `${r.season_usg.toFixed(1)}%` },
          { key: 'l5', label: `${windowDays}d USG%`, title: `Usage rate over the last ${windowDays} days`, cell: r => `${r.l5_usg.toFixed(1)}%` },
          { key: 'delta', label: 'Δ USG vs season', title: `${windowDays}d usage minus season usage, in points.`, cell: r => <DeltaPill value={r.delta_usg} unit="%" /> },
          { key: 'dmpg', label: 'Δ MPG', wide: true, title: `Change: ${windowDays}d MPG minus season MPG`, cell: r => mpgChange(r.delta_mpg) },
          { key: 'g15', label: `G(${windowDays}d)`, wide: true, cell: r => r.games_last_15d },
        ]}
        afterColumns={{
          label: 'Role',
          title: 'Role change label based on ΔUSG and ΔMPG thresholds — see note above',
          cell: r => <RoleBadge badge={r.role_badge} />,
        }}
        renderChart={r => <TrendGameLogChart playerId={r.player_id} playerName={r.player_name} mode="usage" windowDays={windowDays} />}
      />
    </div>
  )
}

// Chart in an expanded row: starts on the category the row is about, the
// player's other league categories one click away.
function CategoryRowChart({ item, initial, cats, windowDays }: {
  item: CategoryMoverItem
  initial: CountingCategory
  cats: CountingCategory[]
  windowDays: number
}) {
  const [cat, setCat] = useState<CountingCategory>(initial)
  return (
    <TrendGameLogChart
      playerId={item.player_id}
      playerName={item.player_name}
      mode="category"
      windowDays={windowDays}
      category={cat}
      categories={cats}
      onCategoryChange={setCat}
    />
  )
}

const itemOf = (row: CategoryRow) => row.item

export function CategoryTable({ items, cat, cats, reverse, filters, windowDays }: {
  items: CategoryMoverItem[]
  cat: CountingCategory
  cats: CountingCategory[]
  reverse: ReadonlySet<string>
  filters: Filters
  windowDays: number
}) {
  const rows = useMemo(() => flaggedRows(items, cat), [items, cat])
  return (
    <div>
      <p className="text-xs text-muted mb-2">
        Δ MPG shows whether the minutes moved with it.{reverse.has(cat) && <> For {cat}, fewer is better.</>} Click any row for the game-by-game chart.
      </p>
      <MoversTable
        caption={`${cat} changes`}
        rows={rows}
        playerOf={itemOf}
        sortValues={CAT_SORT_VAL}
        filters={filters}
        columns={[
          { key: 'team', label: 'Team', wide: true, tone: 'text-muted', cell: r => r.item.pro_team },
          { key: 'season', label: `Season ${cat}`, title: `${cat} per game, full season`, cell: r => r.stat.season_avg.toFixed(1) },
          { key: 'l5', label: `${windowDays}d ${cat}`, title: `${cat} per game over the last ${windowDays} days`, cell: r => r.stat.window_avg.toFixed(1) },
          { key: 'delta', label: `Δ ${cat} vs season`, title: `Change: ${windowDays}d ${cat} per game minus season`, cell: r => <DeltaPill value={r.stat.delta} unit="" good={isGoodChange(r.stat.delta, cat, reverse)} /> },
          { key: 'dmpg', label: 'Δ MPG', wide: true, title: `Change: ${windowDays}d MPG minus season MPG`, cell: r => mpgChange(r.item.window_mpg - r.item.season_mpg) },
          { key: 'g15', label: `G(${windowDays}d)`, wide: true, cell: r => r.item.games_last_15d },
        ]}
        renderChart={r => <CategoryRowChart item={r.item} initial={cat} cats={cats} windowDays={windowDays} />}
      />
    </div>
  )
}
