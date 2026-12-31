import { useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import type { LiveBlock, RankingStats, TeamRankChange } from '../../../types/api'
import DataDateBadge from '../../../components/DataDateBadge'
import { MyTeamMark } from '../../../components/MyTeamMark'
import { LiveBadgeMobile } from '../../../ui/LiveBadgeMobile'
import { HeatValue } from '../../../components/rankings/HeatValue'
import { heatNote } from '../../../utils/rankingsTable'
import { PhoneButton, Chip, ChipRow, DataTable, Delta, RowButton, Segmented, SelectSheet, type Column, PhoneNotice } from '../../../ui'
import './rankings.css'

export type RankingsView = 'standings' | 'rankings'
export type RankingsMode = 'averages' | 'totals'
export type RankingsLayout = 'cards' | 'table'
type SortDir = 'asc' | 'desc'

/**
 * Phone view of Standings & Rankings (mobile redesign, step 4).
 *
 * `pages/Rankings.tsx` owns all state, URL sync and data; this only lays the
 * same controls and numbers out for a phone: Layout / Show / Values toggles,
 * a collapsible date range (From/To, Apply, Clear, Quick range), the movers
 * toggle, the two summary tiles, and either a table with "#rank team" pinned
 * or one card per team. Both views show last night's rank, Total and GP moves
 * and each category's ▲/▼ (places moved in it in Standings, where cells are
 * raw stats); Totals standings add the grey stat added ("+118"). Standings
 * also have the heatmap: cells colored against the league average, and a tap
 * on a row spotlights the team instead of opening it (its name still does).
 */
export interface RankingsMobileProps {
  title: string
  explainer: string
  dataDate?: string | null
  espnUpdatedAt?: string | null
  live?: LiveBlock | null
  /** The averages/totals live note; it opens from the badge on a phone. */
  liveNote?: string | null
  share: ReactNode

  layout: RankingsLayout
  onLayout: (v: RankingsLayout) => void
  view: RankingsView
  onView: (v: RankingsView) => void
  mode: RankingsMode
  onMode: (v: RankingsMode) => void

  startDate: string
  endDate: string
  minDate?: string | null
  today: string
  dateError: string
  onStartDate: (v: string) => void
  onEndDate: (v: string) => void
  onApply: () => void
  onClear: () => void
  onQuickRange: (days: number) => void
  /** Applied range label ("Nov 1 – Nov 6"); empty for the season. */
  appliedRangeLabel: string
  mismatchNote?: string
  rangeError?: string

  hasMoves: boolean
  showMoves: boolean
  onToggleMoves: () => void

  pace?: number | null
  daysLeft?: number | null

  rankings: RankingStats[]
  categoryKeys: string[]
  movesByTeam: Map<number, TeamRankChange>
  cellDisplay: (team: RankingStats, key: string) => string | number | undefined
  /** The heatmap switch; only Standings have one. */
  heatSwitch: ReactNode
  /** Color of a category or `gp` cell; undefined while the heatmap is off. */
  heatStyle?: (teamId: number, key: string) => CSSProperties | undefined
  /** Games added beside a GP; null when there is nothing to show. */
  gpAddedOf: (teamId: number) => number | null
  spotlightId: number | null
  onSpotlight: (teamId: number) => void
  sortBy: string
  sortOrder: SortDir
  onSort: (column: string) => void
  onSortBy: (column: string) => void
  onToggleOrder: () => void
  isMyTeam: (teamId: number) => boolean
}

const QUICK_DAYS = [1, 7, 15, 30] as const

export function RankingsMobile(p: RankingsMobileProps) {
  const navigate = useNavigate()
  const [rangeOpen, setRangeOpen] = useState(false)
  const isStandings = p.view === 'standings'
  const moveOf = (teamId: number) => p.movesByTeam.get(teamId)
  // Totals standings also show the raw stat added (PTS +118) before the ▲/▼.
  const statAdded = isStandings && p.mode === 'totals'
  const categoryDelta = (teamId: number, k: string) => {
    const m = moveOf(teamId)
    if (!m) return null
    const places = <Delta value={m.categories[k]} digits={1} />
    if (!statAdded) return places
    return (
      <>
        <Delta value={m.stat_deltas?.[k]} kind="stat" />
        {places}
      </>
    )
  }
  const { heatStyle } = p
  const onRow = (t: RankingStats) => (heatStyle ? p.onSpotlight(t.team.team_id) : navigate(`/team/${t.team.team_id}`))
  // The name opens the team, so for a screen reader the place is what spotlights the row.
  const place = (t: RankingStats, i: number) => {
    const text = `#${t.rank || i + 1}`
    return heatStyle ? (
      <RowButton aria-pressed={p.spotlightId === t.team.team_id} aria-label={`${text}, spotlight ${t.team.team_name}`} onClick={() => p.onSpotlight(t.team.team_id)}>
        {text}
      </RowButton>
    ) : text
  }
  const heatCell = (t: RankingStats, k: string) => (
    <HeatValue value={p.cellDisplay(t, k)} note={heatNote(t, k, moveOf(t.team.team_id), statAdded)} />
  )
  // When moves are on screen every number gets a fixed-width slot for its
  // ▲/▼, so values (and ranks) stay in a straight column with or without one.
  const slots = p.movesByTeam.size > 0
  const withDelta = (value: ReactNode, delta: ReactNode) =>
    slots ? (
      <span className="mr-rk-num">
        {value}
        <span className="mr-rk-dslot">{delta}</span>
      </span>
    ) : (
      value
    )

  const sortOptions = [
    { value: 'rank', label: 'Rank' },
    { value: 'team', label: 'Team' },
    ...p.categoryKeys.map((k) => ({ value: k, label: k })),
    { value: 'total_points', label: 'Total' },
    { value: 'gp', label: 'GP' },
  ]

  const teamLink = (t: RankingStats, className: string) => (
    <Link to={`/team/${t.team.team_id}`} className={className} onClick={(e) => e.stopPropagation()}>
      {t.team.team_name}
    </Link>
  )

  const headSortBtn = (key: string, label: string) => {
    const active = p.sortBy === key
    return (
      <button
        type="button"
        className="mr-th-btn mr-rk-hsort"
        aria-label={`Sort by ${key === 'rank' ? 'rank' : 'team name'}`}
        aria-pressed={active}
        onClick={() => p.onSort(key)}
      >
        {label}
        {active && <span aria-hidden="true">{p.sortOrder === 'asc' ? ' ▲' : ' ▼'}</span>}
      </button>
    )
  }

  const columns: Column<RankingStats>[] = [
    {
      key: 'team',
      // Rank and Team were two sortable columns; pinned together they keep both sorts.
      header: (
        <span className="mr-rk-pinhead">
          {headSortBtn('rank', '#')}
          {headSortBtn('team', 'TEAM')}
        </span>
      ),
      pinned: true,
      cell: (t, i) => (
        <span className="mr-rk-pin">
          <span className="mr-rk-rank">{place(t, i)}</span>
          {slots && (
            <span className="mr-rk-dslot mr-rk-rank-slot">
              <Delta value={moveOf(t.team.team_id)?.rank_delta} kind="total" />
            </span>
          )}
          {teamLink(t, 'mr-rk-name')}
        </span>
      ),
    },
    ...p.categoryKeys.map<Column<RankingStats>>((k) => (heatStyle
      ? {
          key: k,
          header: k,
          sortable: true,
          align: 'center',
          className: 'mr-rk-heat',
          cellStyle: (t) => heatStyle(t.team.team_id, k),
          cell: (t) => heatCell(t, k),
        }
      : {
          key: k,
          header: k,
          sortable: true,
          cell: (t) => withDelta(p.cellDisplay(t, k), categoryDelta(t.team.team_id, k)),
        })),
    {
      key: 'total_points',
      header: 'TOTAL',
      headerLabel: 'Total',
      sortable: true,
      className: 'mr-rk-total',
      cell: (t) => {
        const m = moveOf(t.team.team_id)
        return withDelta(p.cellDisplay(t, 'total_points'), m && <Delta value={m.total_delta} kind="total" digits={1} />)
      },
    },
    {
      key: 'gp',
      header: 'GP',
      sortable: true,
      ...(heatStyle
        ? {
            align: 'center',
            className: 'mr-rk-heat mr-rk-heat-gp',
            cellStyle: (t) => heatStyle(t.team.team_id, 'gp'),
            cell: (t) => {
              const added = p.gpAddedOf(t.team.team_id)
              return <HeatValue value={p.cellDisplay(t, 'gp')} note={added ? `+${added}` : ''} />
            },
          }
        : {
            className: 'mr-rk-gp',
            cell: (t) => withDelta(p.cellDisplay(t, 'gp'), <Delta value={p.gpAddedOf(t.team.team_id)} kind="gp" />),
          }),
    },
  ]

  const rangeButtonLabel = p.appliedRangeLabel || 'Season'

  return (
    <div className="mr-root mr-rk">
      <div className="mr-rk-title">
        <div className="mr-rk-title-text">
          <h1 className="mr-h1">{p.title}</h1>
          {p.appliedRangeLabel && <span className="mr-rk-range-sub">{p.appliedRangeLabel}</span>}
          {p.dataDate ? <DataDateBadge dataDate={p.dataDate} /> : <LiveBadgeMobile live={p.live} espnUpdatedAt={p.espnUpdatedAt} note={p.liveNote} />}
        </div>
        <div className="mr-rk-share">{p.share}</div>
      </div>
      <p className="mr-meta mr-rk-explain">{p.explainer}</p>

      <div className="mr-rk-three">
        <div className="mr-rk-lab">
          <span className="mr-meta">Layout</span>
          <Segmented
            label="Layout"
            size="sm"
            value={p.layout}
            onChange={p.onLayout}
            options={[{ value: 'table', label: 'Table' }, { value: 'cards', label: 'Cards' }]}
          />
        </div>
        <div className="mr-rk-lab">
          <span className="mr-meta">Show</span>
          <Segmented
            label="Show"
            size="sm"
            value={p.view}
            onChange={p.onView}
            options={[{ value: 'standings', label: 'Standings' }, { value: 'rankings', label: 'Rankings' }]}
          />
        </div>
        <div className="mr-rk-lab">
          <span className="mr-meta">Values</span>
          <Segmented
            label="Values"
            size="sm"
            value={p.mode}
            onChange={p.onMode}
            options={[{ value: 'averages', label: 'Averages' }, { value: 'totals', label: 'Totals' }]}
          />
        </div>
      </div>

      <div className="mr-rk-frow">
        <button
          type="button"
          className="mr-select mr-rk-grow"
          aria-expanded={rangeOpen}
          aria-controls="mr-rk-range"
          onClick={() => setRangeOpen((o) => !o)}
        >
          <span className="mr-select-label">
            Date range: <b>{rangeButtonLabel}</b>
          </span>
          <span className="mr-caret" aria-hidden="true">{rangeOpen ? '▴' : '▾'}</span>
        </button>
        {p.hasMoves && (
          <Chip selected={p.showMoves} onClick={p.onToggleMoves}>
            <span aria-hidden="true">▲▼</span>
            {p.showMoves ? 'Hide movers' : 'Show movers'}
          </Chip>
        )}
      </div>

      {rangeOpen && (
        <div id="mr-rk-range" className="mr-card mr-rk-range">
          <div className="mr-rk-frow">
            <label className="mr-rk-inp">
              <span>From</span>
              <input
                type="date"
                value={p.startDate}
                min={p.minDate ?? undefined}
                max={p.endDate || p.today}
                onChange={(e) => p.onStartDate(e.target.value)}
              />
            </label>
            <label className="mr-rk-inp">
              <span>To</span>
              <input
                type="date"
                value={p.endDate}
                min={p.startDate || (p.minDate ?? undefined)}
                max={p.today}
                onChange={(e) => p.onEndDate(e.target.value)}
              />
            </label>
          </div>
          <div className="mr-rk-frow mr-rk-end">
            <button type="button" className="mr-link" onClick={() => p.onEndDate(p.today)}>
              To today
            </button>
          </div>
          <div className="mr-rk-frow">
            <PhoneButton variant="primary" size="sm" grow disabled={!p.startDate || !p.endDate || !!p.dateError} onClick={p.onApply}>
              Apply
            </PhoneButton>
            <PhoneButton size="sm" grow onClick={p.onClear}>
              Clear
            </PhoneButton>
          </div>
          <span className="mr-meta">Quick range</span>
          <ChipRow label="Quick date range presets">
            {QUICK_DAYS.map((d) => (
              <Chip key={d} onClick={() => p.onQuickRange(d)} aria-label={`Set date range to last ${d} days through today`}>
                Last {d}d
              </Chip>
            ))}
          </ChipRow>
          {p.dateError && <p className="mr-rk-err" role="alert">{p.dateError}</p>}
        </div>
      )}

      {p.mismatchNote && <PhoneNotice>{p.mismatchNote}</PhoneNotice>}
      {p.rangeError && <PhoneNotice tone="error">{p.rangeError}</PhoneNotice>}

      <div className="mr-tiles mr-c2">
        <div className="mr-tile bg-mr-card! px-2.5!">
          <span className="mr-tile-k">⚡ NBA Avg Pace</span>
          <span className="mr-tile-v">{p.pace == null ? '—' : p.pace.toFixed(1)}</span>
        </div>
        <div className="mr-tile bg-mr-card! px-2.5!">
          <span className="mr-tile-k">📅 Days Remaining</span>
          <span className="mr-tile-v">{p.daysLeft ?? 0}</span>
        </div>
      </div>

      <div className={p.heatSwitch ? 'mr-rk-heatbox' : 'contents'}>
      {p.heatSwitch && <div className="mr-rk-heatbar">{p.heatSwitch}</div>}
      {p.layout === 'table' ? (
        <DataTable
          caption={p.title}
          columns={columns}
          rows={p.rankings}
          rowKey={(t) => String(t.team.team_id)}
          sort={{ key: p.sortBy, dir: p.sortOrder }}
          onSortChange={(s) => p.onSort(s.key)}
          isHighlighted={(t) => p.isMyTeam(t.team.team_id)}
          onRowClick={onRow}
          rowClassName={(t) => (p.spotlightId === t.team.team_id ? 'mr-rk-spot' : undefined)}
          className={`mr-rk-table ${slots ? 'mr-rk-slots' : ''} ${slots && statAdded && !heatStyle ? 'mr-rk-stat-slots' : ''}`.trim()}
        />
      ) : (
        <>
          <div className="mr-rk-frow">
            <span className="mr-meta">Sort by</span>
            <SelectSheet id="rankings-sort" label="Sort by" options={sortOptions} value={p.sortBy} onChange={p.onSortBy} />
            <PhoneButton
              size="sm"
              onClick={p.onToggleOrder}
              aria-label={p.sortOrder === 'asc' ? 'Sort ascending' : 'Sort descending'}
            >
              {p.sortOrder === 'asc' ? '↑ Asc' : '↓ Desc'}
            </PhoneButton>
          </div>
          <ul className="mr-rk-cards" aria-label={p.title}>
            {p.rankings.map((t, i) => {
              const m = moveOf(t.team.team_id)
              const my = p.isMyTeam(t.team.team_id)
              const gpAdded = p.gpAddedOf(t.team.team_id)
              return (
                <li key={t.team.team_id} className={`mr-card mr-rk-card ${my ? 'mr-rk-me' : ''} ${p.spotlightId === t.team.team_id ? 'mr-rk-spot' : ''}`.trim()} onClick={() => onRow(t)}>
                  <div className="mr-rk-card-head">
                    <span className="mr-h2 mr-rk-card-name">
                      <span>{place(t, i)}</span>
                      {m && <Delta value={m.rank_delta} />}
                      <span aria-hidden="true">&nbsp;·&nbsp;</span>
                      {teamLink(t, 'mr-rk-name')}
                      <MyTeamMark teamId={t.team.team_id} />
                    </span>
                    <span className="mr-rk-tot">
                      <span className="mr-tile-k">Total</span>
                      <b>{p.cellDisplay(t, 'total_points')}</b>
                      {m && <span className="mr-rk-tot-d"><Delta value={m.total_delta} kind="total" digits={1} /></span>}
                    </span>
                    <span className="mr-rk-tot">
                      <span className="mr-tile-k">GP</span>
                      <b>{p.cellDisplay(t, 'gp')}</b>
                      {(m || gpAdded !== null) && <span className="mr-rk-tot-d"><Delta value={gpAdded} kind="gp" /></span>}
                    </span>
                  </div>
                  <div className={heatStyle ? 'mr-rk-hgrid' : 'mr-rk-cgrid'}>
                    {p.categoryKeys.map((k) => heatStyle ? (
                      <div key={k} className="mr-rk-hg" style={heatStyle(t.team.team_id, k)}>
                        <span>{k}</span>
                        {heatCell(t, k)}
                      </div>
                    ) : (
                      <div key={k} className="mr-rk-cg">
                        <span className="mr-tile-k">{k}</span>
                        {isStandings && slots
                          // Raw stats are wide ("46.7000%", "4837 +125▼1"): moves go under the value.
                          ? (
                            <span className="mr-rk-stack">
                              <b>{p.cellDisplay(t, k)}</b>
                              <span className="mr-rk-stack-d">{categoryDelta(t.team.team_id, k)}</span>
                            </span>
                          )
                          : withDelta(<b>{p.cellDisplay(t, k)}</b>, categoryDelta(t.team.team_id, k))}
                      </div>
                    ))}
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
      </div>
    </div>
  )
}
