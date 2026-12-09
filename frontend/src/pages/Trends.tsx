import { Fragment, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { usePersistedState } from '../hooks/usePersistedState'
import { useUrlState, enumParam, intParam, type UrlParam } from '../hooks/useUrlState'
import {
  useGetTrendsMinutesQuery,
  useGetTrendsUsageQuery,
  useGetTrendsRegressionQuery,
  useGetTrendsCategoriesQuery,
  useGetTrendGameLogQuery,
} from '../store/api/fantasyApi'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import TrendGameLogChart from '../components/TrendGameLogChart'
import { RangeLegend, RangeStrip } from '../components/shooting/RangeStrip'
import { shotsWord, signed, verdict } from '../components/shooting/format'
import InfoTip from '../components/InfoTip'
import DateRangePicker from '../components/DateRangePicker'
import { BASELINE_LABEL } from '../utils/trendBaseline'
import { toLocalIso, daysBetween, formatShort } from '../utils/dateRange'
import type { MinutesMoverItem, UsageRoleItem, RegressionPlayerGroup, RegressionStatItem, RegressionStat, RegressionMode, CustomDateRange, CategoryMoverItem, CountingCategory } from '../types/api'
import { countingCategoriesOf, isGoodChange } from '../utils/categoryTrends'
import { fantasyTeamOptionLabel } from '../myTeam/display'
import {
  TABS, TAB_MODE, ALL_POSITIONS, BASELINE_OPTIONS, FORM_BASELINE_OPTIONS, OWNERSHIP_OPTIONS, WINDOW_OPTIONS,
  MIN_SORT_VAL, USG_SORT_VAL, CAT_SORT_VAL, MAKES_LABEL, NORMALIZES_COL, normalizeDelta, passesShared, sortRegressionGroups,
  type TabKey, type Ownership, type Filters,
} from '../utils/trendsShared'
import { useMyTeam } from '../context/MyTeamContext'
import { useMobileRedesign } from '../mobile/flag'
import MobileTrends from '../mobile/trends/MobileTrends'

const MIN_CUSTOM_WINDOW_DAYS = 5
const MAX_CUSTOM_WINDOW_DAYS = 60

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() + days)
  return toLocalIso(dt)
}

function subDaysIso(iso: string, days: number): string {
  return addDaysIso(iso, -days)
}

function ExpandRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr className="bg-gray-50/70 dark:bg-gray-900/40 border-b border-gray-200 dark:border-gray-700">
      <td colSpan={colSpan} className="p-0">
        {/* sticky-left so the chart stays on screen however far the table is scrolled */}
        <div className="sticky left-0 px-2 sm:px-4 py-3" style={{ width: 'min(100%, calc(100vw - 3.5rem))' }}>{children}</div>
      </td>
    </tr>
  )
}

function useExpandedSet() {
  const [open, setOpen] = useState<Set<number>>(new Set())
  const toggle = (id: number) => setOpen(prev => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })
  return { open, toggle }
}

function Caret({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 8 10"
      aria-hidden="true"
      className={`inline-block w-2 h-2.5 mr-1.5 align-[-1px] transition-transform ${open ? 'rotate-90 text-blue-500' : 'text-gray-400 dark:text-gray-500'}`}
    >
      <path d="M0 0 L8 5 L0 10 Z" fill="currentColor" />
    </svg>
  )
}

function StatusBadge({ fantasyStatus }: { fantasyStatus: string }) {
  if (fantasyStatus === 'FA') {
    return <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300">FA</span>
  }
  return <span className="text-gray-400 dark:text-gray-500 text-xs">{fantasyStatus}</span>
}

// good: colour override for reverse-scored categories (TO), where a rise is bad.
// The arrow always follows the raw direction; the colour follows fantasy value.
function DeltaPill({ value, unit, decimals = 1, good }: { value: number; unit: string; decimals?: number; good?: boolean }) {
  const up = value >= 0
  const sign = up ? '+' : ''
  return (
    <span
      className={`inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-full text-xs whitespace-nowrap ${
        good ?? up
          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400'
          : 'bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400'
      }`}
    >
      {up ? '▲' : '▼'} {sign}{value.toFixed(decimals)}{unit}
    </span>
  )
}

function Th({ col, label, sortCol, sortAsc, onSort, className = '', title }: {
  col: string
  label: string
  sortCol: string
  sortAsc: boolean
  onSort: (col: string) => void
  className?: string
  title?: string
}) {
  const active = sortCol === col
  return (
    <th
      className={`px-1.5 sm:px-3 py-2 text-left text-[10px] sm:text-xs font-semibold uppercase tracking-wide whitespace-nowrap ${active ? 'text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'} ${className}`}
    >
      <span
        onClick={() => onSort(col)}
        tabIndex={0}
        role="button"
        onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onSort(col)}
        aria-sort={active ? (sortAsc ? 'ascending' : 'descending') : 'none'}
        className="inline-flex items-center gap-1 cursor-pointer select-none"
      >
        {label}{active ? (sortAsc ? ' ▲' : ' ▼') : ''}
      </span>
      {title && <InfoTip title={label} body={title} className="normal-case font-normal align-middle ml-0.5" />}
    </th>
  )
}

// noneQualify: the backend returned nobody (its eligibility gates aren't met
// yet, typically early season), as opposed to the page's filters hiding rows.
function EmptyRow({ colSpan, noneQualify, hint }: { colSpan: number; noneQualify: boolean; hint?: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="text-center text-gray-400 dark:text-gray-500 py-8 px-4 text-sm">
        {noneQualify ? (
          <>
            No players qualify yet.
            {hint && <p className="mt-1">{hint}</p>}
          </>
        ) : 'No players match current filters.'}
      </td>
    </tr>
  )
}

function MinutesTable({ items, filters, windowDays }: { items: MinutesMoverItem[]; filters: Filters; windowDays: number }) {
  const [sortCol, setSortCol] = useState('delta')
  const [sortAsc, setSortAsc] = useState(false)
  const { open: expanded, toggle } = useExpandedSet()

  const rows = useMemo(() => {
    const filtered = items.filter(r => passesShared(r, filters))
    const getVal = MIN_SORT_VAL[sortCol] ?? MIN_SORT_VAL.delta
    return [...filtered].sort((a, b) => {
      const av = getVal(a), bv = getVal(b)
      const cmp = typeof av === 'string' ? av.localeCompare(bv as string) : (av as number) - (bv as number)
      return sortAsc ? cmp : -cmp
    })
  }, [items, filters, sortCol, sortAsc])

  const handleSort = (col: string) => {
    if (col === sortCol) setSortAsc(a => !a)
    else { setSortCol(col); setSortAsc(false) }
  }

  return (
    <div className="overflow-auto max-h-[70vh] rounded-lg">
      <table className="w-full text-xs sm:text-sm">
        <thead className="sticky top-0 z-20 bg-gray-50 dark:bg-gray-900">
          <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
            <Th col="player" label="Player" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700" />
            <Th col="team" label="Team" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" />
            <Th col="pos" label="Pos" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" />
            <Th col="season" label="Season MPG" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title="Minutes per game, full season" />
            <Th col="l5" label={`${windowDays}d MPG`} sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title={`Minutes per game over the last ${windowDays} days`} />
            <Th col="delta" label="Δ MPG vs season" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title={`Change: ${windowDays}d MPG minus season MPG`} />
            <Th col="gp" label="GP" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" />
            <Th col="g15" label={`G(${windowDays}d)`} sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" />
            <th className="px-1.5 sm:px-3 py-2 text-left text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400" title="Fantasy owner, or FA if unrostered">Owner</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <EmptyRow colSpan={9} noneQualify={items.length === 0} />}
          {rows.map(r => {
            const open = expanded.has(r.player_id)
            return (
            <Fragment key={r.player_id}>
            <tr
              onClick={() => toggle(r.player_id)}
              tabIndex={0}
              role="button"
              aria-expanded={open}
              onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && toggle(r.player_id)}
              className="group cursor-pointer border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50"
            >
              <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 border-r border-gray-200 dark:border-gray-700">
                <Caret open={open} />
                {r.player_name}
                {r.low_sample && <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400">partial</span>}
              </td>
              <td className="hidden sm:table-cell px-3 py-2 text-gray-500 dark:text-gray-400">{r.pro_team}</td>
              <td className="hidden sm:table-cell px-3 py-2 text-gray-500 dark:text-gray-400">{r.position}</td>
              <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-700 dark:text-gray-300">{r.season_mpg.toFixed(1)}</td>
              <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-700 dark:text-gray-300">{r.l5_mpg.toFixed(1)}</td>
              <td className="px-1.5 sm:px-3 py-1.5 sm:py-2"><DeltaPill value={r.delta_mpg} unit="" /></td>
              <td className="hidden sm:table-cell px-3 py-2 text-gray-700 dark:text-gray-300">{r.season_gp}</td>
              <td className="hidden sm:table-cell px-3 py-2 text-gray-700 dark:text-gray-300">{r.games_last_15d}</td>
              <td className="px-1.5 sm:px-3 py-1.5 sm:py-2"><StatusBadge fantasyStatus={r.fantasy_status} /></td>
            </tr>
            {open && (
              <ExpandRow colSpan={9}>
                <TrendGameLogChart playerId={r.player_id} playerName={r.player_name} mode="minutes" windowDays={windowDays} />
              </ExpandRow>
            )}
            </Fragment>
          )})}
        </tbody>
      </table>
    </div>
  )
}

function RoleBadge({ badge }: { badge: string | null }) {
  if (!badge) return <span className="text-gray-400 dark:text-gray-500">—</span>
  const up = badge.includes('↑')
  return (
    <span className={`inline-block text-[10.5px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${up ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400' : 'bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400'}`}>
      {badge}
    </span>
  )
}

function UsageTable({ items, filters, windowDays }: { items: UsageRoleItem[]; filters: Filters; windowDays: number }) {
  const [sortCol, setSortCol] = useState('delta')
  const [sortAsc, setSortAsc] = useState(false)
  const { open: expanded, toggle } = useExpandedSet()

  const rows = useMemo(() => {
    const filtered = items.filter(r => passesShared(r, filters))
    const getVal = USG_SORT_VAL[sortCol] ?? USG_SORT_VAL.delta
    return [...filtered].sort((a, b) => {
      const av = getVal(a), bv = getVal(b)
      const cmp = typeof av === 'string' ? av.localeCompare(bv as string) : (av as number) - (bv as number)
      return sortAsc ? cmp : -cmp
    })
  }, [items, filters, sortCol, sortAsc])

  const handleSort = (col: string) => {
    if (col === sortCol) setSortAsc(a => !a)
    else { setSortCol(col); setSortAsc(false) }
  }

  return (
    <div>
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
        <b>Role ↑/↓</b> = minutes AND usage moved together (≥4 MPG and ≥2pp usage). <b>Minutes ↑/↓</b> = minutes moved, usage didn't.{' '}
        <b>Usage ↑/↓</b> = usage moved on flat minutes. Δ USG / Δ MPG columns show the raw numbers behind each label. Click any row for the game-by-game chart.
      </p>
      <div className="overflow-auto max-h-[70vh] rounded-lg">
        <table className="w-full text-xs sm:text-sm">
          <thead className="sticky top-0 z-20 bg-gray-50 dark:bg-gray-900">
            <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
              <Th col="player" label="Player" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700" />
              <Th col="team" label="Team" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" />
              <Th col="season" label="Season USG%" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title="Usage rate (% of team plays used by this player while on court), full season" />
              <Th col="l5" label={`${windowDays}d USG%`} sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title={`Usage rate over the last ${windowDays} days`} />
              <Th col="delta" label="Δ USG vs season" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title={`${windowDays}d usage minus season usage, in points.`} />
              <Th col="dmpg" label="Δ MPG" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" title={`Change: ${windowDays}d MPG minus season MPG`} />
              <Th col="g15" label={`G(${windowDays}d)`} sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" />
              <th className="px-1.5 sm:px-3 py-2 text-left text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400" title="Role change label based on ΔUSG and ΔMPG thresholds — see note above">Role</th>
              <th className="px-1.5 sm:px-3 py-2 text-left text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400" title="Fantasy owner, or FA if unrostered">Owner</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <EmptyRow colSpan={9} noneQualify={items.length === 0} />}
            {rows.map(r => {
              const open = expanded.has(r.player_id)
              return (
              <Fragment key={r.player_id}>
              <tr
                onClick={() => toggle(r.player_id)}
                tabIndex={0}
                role="button"
                aria-expanded={open}
                onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && toggle(r.player_id)}
                className="group cursor-pointer border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50"
              >
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 border-r border-gray-200 dark:border-gray-700"><Caret open={open} />{r.player_name}</td>
                <td className="hidden sm:table-cell px-3 py-2 text-gray-500 dark:text-gray-400">{r.pro_team}</td>
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-700 dark:text-gray-300">{r.season_usg.toFixed(1)}%</td>
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-700 dark:text-gray-300">{r.l5_usg.toFixed(1)}%</td>
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2"><DeltaPill value={r.delta_usg} unit="%" /></td>
                <td className="hidden sm:table-cell px-3 py-2 text-gray-700 dark:text-gray-300">{r.delta_mpg >= 0 ? '+' : ''}{r.delta_mpg.toFixed(1)}mpg</td>
                <td className="hidden sm:table-cell px-3 py-2 text-gray-700 dark:text-gray-300">{r.games_last_15d}</td>
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2"><RoleBadge badge={r.role_badge} /></td>
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2"><StatusBadge fantasyStatus={r.fantasy_status} /></td>
              </tr>
              {open && (
                <ExpandRow colSpan={9}>
                  <TrendGameLogChart playerId={r.player_id} playerName={r.player_name} mode="usage" windowDays={windowDays} />
                </ExpandRow>
              )}
              </Fragment>
            )})}
          </tbody>
        </table>
      </div>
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

function CategoryTable({ items, cat, cats, reverse, filters, windowDays }: {
  items: CategoryMoverItem[]
  cat: CountingCategory
  cats: CountingCategory[]
  reverse: ReadonlySet<string>
  filters: Filters
  windowDays: number
}) {
  const [sortCol, setSortCol] = useState('delta')
  const [sortAsc, setSortAsc] = useState(false)
  const { open: expanded, toggle } = useExpandedSet()

  const flagged = useMemo(() => items.flatMap(item => {
    const stat = item.stats.find(s => s.cat === cat)
    return stat?.flagged ? [{ item, stat }] : []
  }), [items, cat])

  const rows = useMemo(() => {
    const filtered = flagged.filter(r => passesShared(r.item, filters))
    const getVal = CAT_SORT_VAL[sortCol] ?? CAT_SORT_VAL.delta
    return [...filtered].sort((a, b) => {
      const av = getVal(a), bv = getVal(b)
      const cmp = typeof av === 'string' ? av.localeCompare(bv as string) : (av as number) - (bv as number)
      return sortAsc ? cmp : -cmp
    })
  }, [flagged, filters, sortCol, sortAsc])

  const handleSort = (col: string) => {
    if (col === sortCol) setSortAsc(a => !a)
    else { setSortCol(col); setSortAsc(false) }
  }

  return (
    <div>
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
        Δ MPG shows whether the minutes moved with it.{reverse.has(cat) && <> For {cat}, fewer is better.</>} Click any row for the game-by-game chart.
      </p>
      <div className="overflow-auto max-h-[70vh] rounded-lg">
        <table className="w-full text-xs sm:text-sm">
          <thead className="sticky top-0 z-20 bg-gray-50 dark:bg-gray-900">
            <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
              <Th col="player" label="Player" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700" />
              <Th col="team" label="Team" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" />
              <Th col="season" label={`Season ${cat}`} sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title={`${cat} per game, full season`} />
              <Th col="l5" label={`${windowDays}d ${cat}`} sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title={`${cat} per game over the last ${windowDays} days`} />
              <Th col="delta" label={`Δ ${cat} vs season`} sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title={`Change: ${windowDays}d ${cat} per game minus season`} />
              <Th col="dmpg" label="Δ MPG" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" title={`Change: ${windowDays}d MPG minus season MPG`} />
              <Th col="g15" label={`G(${windowDays}d)`} sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" />
              <th className="px-1.5 sm:px-3 py-2 text-left text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400" title="Fantasy owner, or FA if unrostered">Owner</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <EmptyRow colSpan={8} noneQualify={flagged.length === 0} />}
            {rows.map(({ item: r, stat }) => {
              const open = expanded.has(r.player_id)
              const dmpg = r.window_mpg - r.season_mpg
              return (
              <Fragment key={r.player_id}>
              <tr
                onClick={() => toggle(r.player_id)}
                tabIndex={0}
                role="button"
                aria-expanded={open}
                onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && toggle(r.player_id)}
                className="group cursor-pointer border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50"
              >
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 border-r border-gray-200 dark:border-gray-700">
                  <Caret open={open} />
                  {r.player_name}
                  {r.low_sample && <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400">partial</span>}
                </td>
                <td className="hidden sm:table-cell px-3 py-2 text-gray-500 dark:text-gray-400">{r.pro_team}</td>
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-700 dark:text-gray-300">{stat.season_avg.toFixed(1)}</td>
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-700 dark:text-gray-300">{stat.window_avg.toFixed(1)}</td>
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2"><DeltaPill value={stat.delta} unit="" good={isGoodChange(stat.delta, cat, reverse)} /></td>
                <td className="hidden sm:table-cell px-3 py-2 text-gray-700 dark:text-gray-300">{dmpg >= 0 ? '+' : ''}{dmpg.toFixed(1)}mpg</td>
                <td className="hidden sm:table-cell px-3 py-2 text-gray-700 dark:text-gray-300">{r.games_last_15d}</td>
                <td className="px-1.5 sm:px-3 py-1.5 sm:py-2"><StatusBadge fantasyStatus={r.fantasy_status} /></td>
              </tr>
              {open && (
                <ExpandRow colSpan={8}>
                  <CategoryRowChart item={r} initial={cat} cats={cats} windowDays={windowDays} />
                </ExpandRow>
              )}
              </Fragment>
            )})}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function NormalizePill({ stat }: { stat: RegressionStatItem }) {
  const delta = normalizeDelta(stat)
  return (
    <span className={`whitespace-nowrap ${delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
      {delta >= 0 ? '+' : ''}{delta.toFixed(2)} {MAKES_LABEL[stat.stat]}/g
    </span>
  )
}

function ZCell({ z }: { z: number | null }) {
  if (z === null) return <span className="text-gray-400 dark:text-gray-500">—</span>
  return (
    <span className="whitespace-nowrap text-gray-700 dark:text-gray-300 tabular-nums">
      {z >= 0 ? '+' : ''}{z.toFixed(2)}
    </span>
  )
}

/** "How unusual": the luck test as a small picture (grey band = normal range) and its σ. */
function UnusualCell({ sigma, k }: { sigma: number | null | undefined; k: number }) {
  if (sigma == null) return <span className="text-gray-400 dark:text-gray-500">—</span>
  const out = Math.abs(sigma) >= k
  return (
    <span className="inline-flex items-center gap-1.5" title={verdict(sigma, k)}>
      <RangeStrip className="h-4 w-16" min={-3} max={3} bandLo={-k} bandHi={k} baseline={0} value={sigma} outside={out} />
      <span className={`text-[11px] tabular-nums ${out ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400'}`}>{signed(sigma, 1)}σ</span>
    </span>
  )
}

/** "Makes vs league": eFG% minus expected eFG% (ESPN shots), FG% rows only, and whether his shots got easier. */
function ShotMakingCell({ s }: { s: RegressionStatItem }) {
  if (s.shot_making == null) return <span className="text-gray-400 dark:text-gray-500">—</span>
  return (
    <span className="whitespace-nowrap" title={s.shot_making_sigma != null ? `${signed(s.shot_making_sigma, 1)}σ` : undefined}>
      <span className={`font-semibold tabular-nums ${s.shot_making >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{signed(s.shot_making, 1)}</span>
      {s.xefg_change != null && <span className="block text-[10px] text-gray-400 dark:text-gray-500">{shotsWord(s.xefg_change)}</span>}
    </span>
  )
}

function BaselineCell({ s }: { s: RegressionStatItem }) {
  if (!s.baseline_adjusted) return <>{s.baseline_pct.toFixed(1)}%</>
  return (
    <span className="underline decoration-dotted underline-offset-2 cursor-help"
      title={`Adjusted for his mix of 2s and 3s: his earlier 2P% and 3P% on this season's share of each${s.baseline_plain_pct != null ? ` (plain FG%: ${s.baseline_plain_pct.toFixed(1)}%)` : ''}.`}>
      {s.baseline_pct.toFixed(1)}%
    </span>
  )
}

function RegressionTable({ items, filters, windowDays, baselineSeasons, mode, normalSigma = 1.5, shotLayer = false }: {
  items: RegressionPlayerGroup[]; filters: Filters; windowDays: number; baselineSeasons: number; mode: RegressionMode
  normalSigma?: number; shotLayer?: boolean
}) {
  const isForm = mode === 'form'
  const colCount = isForm ? 11 : shotLayer ? 12 : 11
  const [hideNormal, setHideNormal] = usePersistedState('trends.hideNormalSwings', false)
  const [sortCol, setSortCol] = useState(isForm ? 'z' : 'dev')
  const [sortAsc, setSortAsc] = useState(false)
  const [statFilter, setStatFilter] = useState<'all' | '3P%' | 'FT%' | 'FG%'>('all')
  const [expanded, setExpanded] = useState<Record<number, RegressionStat>>({})

  const toggleStat = (playerId: number, stat: RegressionStat) => setExpanded(prev => {
    const next = { ...prev }
    if (next[playerId] === stat) delete next[playerId]
    else next[playerId] = stat
    return next
  })

  const groups = useMemo(
    () => sortRegressionGroups(items, filters, statFilter, sortCol, sortAsc, isForm, !isForm && hideNormal ? normalSigma : null),
    [items, filters, statFilter, sortCol, sortAsc, isForm, hideNormal, normalSigma],
  )

  const handleSort = (col: string) => {
    if (col === sortCol) setSortAsc(a => !a)
    else { setSortCol(col); setSortAsc(false) }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <select
          value={statFilter}
          onChange={e => setStatFilter(e.target.value as typeof statFilter)}
          className="w-full sm:w-auto px-2 py-2 sm:py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 text-xs"
        >
          <option value="all">All stats</option>
          <option value="3P%">3P%</option>
          <option value="FT%">FT%</option>
          <option value="FG%">FG%</option>
        </select>
        {!isForm && (
          <button type="button" aria-pressed={hideNormal} onClick={() => setHideNormal(h => !h)}
            title={`Hide rows inside the normal range: a gap luck alone often gives for this many attempts (under ${normalSigma}σ)`}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${hideNormal
              ? 'bg-blue-600 border-blue-600 text-white'
              : 'bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-600'}`}>
            Hide normal ups and downs
          </button>
        )}
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
        {isForm
          ? 'Filter: a gap of at least 1.5 standard errors — so a hot night on thin volume never lists. Ranked by z: the least likely to be luck first.'
          : 'Shows players whose gap is worth at least 0.35 makes a game (attempts a game × gap). A player’s stats are listed together, biggest gap first. How unusual: his season % against his Baseline for this many attempts.'}
      </p>
      {!isForm && <div className="mb-2"><RangeLegend /></div>}
      <div className="overflow-auto max-h-[70vh] rounded-lg">
        <table className="w-full text-xs sm:text-sm">
          <thead className="sticky top-0 z-20 bg-gray-50 dark:bg-gray-900">
            <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
              <Th col="player" label="Player" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700" />
              <Th col="team" label="Team" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" />
              <Th col="g15" label={`G(${windowDays}d)`} sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" />
              <Th col="stat" label="Stat" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title="Shooting category: 3P%, FT%, or FG%" />
              {isForm ? (
                <>
                  <Th col="cur" label={`Last ${windowDays}d %`} sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title={`Shooting % over the last ${windowDays} days only — the stretch being judged.`} />
                  <Th col="base" label="Baseline %" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title="What he normally shoots, excluding this window." />
                  <Th col="dev" label="Gap" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title="Window % minus baseline %. Negative = cold, positive = hot." />
                  <Th col="z" label="z" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title="How unlikely the gap is to be luck. Above 1.5 = notable." />
                  <Th col="att" label="Att/g" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" />
                  <Th col={NORMALIZES_COL} label="If it normalizes" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title="Makes/game change if he reverts to baseline, at current volume." />
                </>
              ) : (
                <>
                  <Th col="cur" label="Season%" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title="Shooting % across the whole season to date (made/attempted below). This is the number compared against the baseline." />
                  <Th col="base" label="Baseline" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title={`What he shot before this season (${BASELINE_LABEL[baselineSeasons]}, the Baseline switch above). FG%: adjusted for his mix of 2s and 3s (his earlier 2P% and 3P% on this season's share of each).`} />
                  <Th col="dev" label="vs Baseline" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title="Season% minus Baseline%. Negative = cold, positive = hot." />
                  <Th col="sigma" label="How unusual" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title={`The luck test: his season % against his Baseline for this many attempts, in standard deviations (σ). Inside the grey band (±${normalSigma}σ) is a gap luck alone gives about 7 times in 8.`} />
                  {shotLayer && <Th col="making" label="Makes vs league" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title="FG% rows: his eFG% minus the league's on shots like his (same area and distance, ESPN play-by-play), in eFG% points. eFG%: FG% with a made three counting as 1.5 makes. Below: whether his shots got easier or harder than last season." />}
                  <Th col="att" label="Att/g" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} className="hidden sm:table-cell" />
                  <Th col={NORMALIZES_COL} label="If it normalizes" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} title="Makes/game change if he reverts to baseline, at current volume." />
                </>
              )}
              <th className="px-1.5 sm:px-3 py-2 text-left text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400" title="Fantasy owner, or FA if unrostered">Owner</th>
            </tr>
          </thead>
          <tbody>
            {groups.length === 0 && (
              <EmptyRow
                colSpan={colCount}
                noneQualify={items.length === 0}
                hint={isForm && baselineSeasons === 0 ? 'Early in the season, try "Last season only".' : undefined}
              />
            )}
            {groups.map(({ group, stats }) => {
              const openStat = expanded[group.player_id]
              const toggle = (stat: RegressionStat) => toggleStat(group.player_id, stat)
              return (
              <Fragment key={group.player_id}>
              {stats.map((s, i) => {
                const active = openStat === s.stat
                return (
                <tr
                  key={`${group.player_id}-${s.stat}`}
                  onClick={() => toggle(s.stat)}
                  tabIndex={0}
                  role="button"
                  aria-expanded={active}
                  onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && toggle(s.stat)}
                  className={`cursor-pointer border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50 ${active ? 'bg-blue-50 dark:bg-blue-900/20' : i > 0 ? 'bg-gray-50/50 dark:bg-gray-900/30' : ''}`}
                >
                  {i === 0 && (
                    <>
                      <td rowSpan={stats.length} className="align-top px-1.5 sm:px-3 py-1.5 sm:py-2 font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap sticky left-0 z-10 bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700">
                        <Caret open={openStat !== undefined} />{group.player_name}
                      </td>
                      <td rowSpan={stats.length} className="hidden sm:table-cell align-top px-3 py-2 text-gray-500 dark:text-gray-400">{group.pro_team}</td>
                      <td rowSpan={stats.length} className="hidden sm:table-cell align-top px-3 py-2 text-gray-700 dark:text-gray-300">{group.games_last_15d}</td>
                    </>
                  )}
                  <td className={`px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-700 dark:text-gray-300 ${i > 0 ? 'pl-5' : ''}`}>
                    {i > 0 && <span className="text-gray-400 dark:text-gray-500">↳ </span>}{s.stat}
                  </td>
                  <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-700 dark:text-gray-300">
                    {s.current_pct.toFixed(1)}%
                    {!isForm && s.attempts != null && <span className="block text-[10px] text-gray-400 dark:text-gray-500 tabular-nums">{s.made}/{s.attempts}</span>}
                  </td>
                  <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-700 dark:text-gray-300"><BaselineCell s={s} /></td>
                  <td className="px-1.5 sm:px-3 py-1.5 sm:py-2"><DeltaPill value={s.dev} unit="%" /></td>
                  {isForm && <td className="px-1.5 sm:px-3 py-1.5 sm:py-2"><ZCell z={s.z} /></td>}
                  {!isForm && <td className="px-1.5 sm:px-3 py-1.5 sm:py-2"><UnusualCell sigma={s.sigma} k={normalSigma} /></td>}
                  {!isForm && shotLayer && <td className="px-1.5 sm:px-3 py-1.5 sm:py-2"><ShotMakingCell s={s} /></td>}
                  <td className="hidden sm:table-cell px-3 py-2 text-gray-700 dark:text-gray-300">{s.attempts_per_game.toFixed(1)}</td>
                  <td className="px-1.5 sm:px-3 py-1.5 sm:py-2"><NormalizePill stat={s} /></td>
                  {i === 0 && <td rowSpan={stats.length} className="align-top px-1.5 sm:px-3 py-1.5 sm:py-2"><StatusBadge fantasyStatus={group.fantasy_status} /></td>}
                </tr>
              )})}
              {openStat !== undefined && (
                <ExpandRow colSpan={colCount}>
                  <Link to={`/player/${group.player_id}?tab=shooting`} className="mb-2 inline-block text-xs text-blue-600 dark:text-blue-400 hover:underline">
                    {group.player_name}’s shooting breakdown →
                  </Link>
                  <TrendGameLogChart
                    playerId={group.player_id}
                    playerName={group.player_name}
                    mode="shooting"
                    regressionMode={mode}
                    windowDays={windowDays}
                    baselineSeasons={baselineSeasons}
                    stat={openStat}
                    qualifiedStats={stats.map(s => s.stat)}
                    onStatChange={stat => setExpanded(prev => ({ ...prev, [group.player_id]: stat }))}
                  />
                </ExpandRow>
              )}
              </Fragment>
            )})}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const DEFAULT_WINDOW_DAYS = 15
const DEFAULT_BASELINE_SEASONS = 2

const windowParam: UrlParam<number> = {
  parse: (raw) => {
    const parsed = Number(raw)
    if (!Number.isInteger(parsed)) return undefined
    return parsed >= MIN_CUSTOM_WINDOW_DAYS && parsed <= MAX_CUSTOM_WINDOW_DAYS ? parsed : undefined
  },
  serialize: (value) => String(value),
  default: DEFAULT_WINDOW_DAYS,
}

const TRENDS_URL_SCHEMA = {
  mode: enumParam<TabKey>(TABS.map(([key]) => key), 'minutes'),
  window: windowParam,
  baseline: intParam(DEFAULT_BASELINE_SEASONS, [0, 1, 2]),
}

export default function Trends() {
  const mobile = useMobileRedesign()
  const [urlState, setUrlState, urlKeys] = useUrlState(TRENDS_URL_SCHEMA)
  const urlBaseline = urlKeys.has('baseline') ? urlState.baseline : undefined
  const urlTabIsForm = TAB_MODE[urlState.mode] === 'form'
  const [tab, setTab] = useState<TabKey>(urlState.mode)
  const [nameFilter, setNameFilter] = useState('')
  const [position, setPosition] = useState<string | null>(null)
  const [positions, setPositions] = useState<string[]>([]) // phone: pick several
  const [windowDays, setWindowDays] = usePersistedState<number>(
    'trends.windowDays',
    DEFAULT_WINDOW_DAYS,
    urlKeys.has('window') ? urlState.window : undefined,
  )
  const [minGames, setMinGames] = usePersistedState('trends.minGames', 2)
  const [ownership, setOwnership] = usePersistedState<Ownership>('trends.ownership', 'all')
  // Every fantasy team by default (like Injuries); My Team is only listed first
  // in the picker, never auto-selected. Not persisted, so nothing stale to clear.
  const [fantasyTeam, setFantasyTeam] = useState<string | null>(null)
  const { myTeam } = useMyTeam()
  // one remembered choice per tab: "prior 2 seasons" is the right default when
  // judging a season line, "this season" when judging current form
  const [seasonBaseline, setSeasonBaseline] = usePersistedState(
    'trends.seasonBaseline',
    DEFAULT_BASELINE_SEASONS,
    urlTabIsForm ? undefined : urlBaseline,
  )
  const [formBaseline, setFormBaseline] = usePersistedState(
    'trends.formBaseline',
    0,
    urlTabIsForm ? urlBaseline : undefined,
  )
  const [categoryChoice, setCategoryChoice] = usePersistedState<string>('trends.category', 'PTS')
  const [customStartIso, setCustomStartIso] = useState<string | null>(null)
  const [customOpen, setCustomOpen] = useState(false)
  const [customError, setCustomError] = useState<string | null>(null)

  const regressionMode = TAB_MODE[tab]
  const isShooting = regressionMode !== undefined
  const isFormTab = regressionMode === 'form'
  const baselineSeasons = isFormTab ? formBaseline : seasonBaseline
  const setBaselineSeasons = isFormTab ? setFormBaseline : setSeasonBaseline

  useEffect(() => {
    setUrlState({
      mode: tab,
      window: windowDays,
      baseline: isShooting ? baselineSeasons : DEFAULT_BASELINE_SEASONS,
    })
  }, [setUrlState, tab, windowDays, isShooting, baselineSeasons])

  const minutesQuery = useGetTrendsMinutesQuery({ windowDays }, { skip: tab !== 'minutes' })
  const usageQuery = useGetTrendsUsageQuery({ windowDays }, { skip: tab !== 'usage' })
  const categoriesQuery = useGetTrendsCategoriesQuery({ windowDays }, { skip: tab !== 'categories' })
  const leagueCats = useMemo(
    () => countingCategoriesOf(categoriesQuery.data?.league_categories),
    [categoriesQuery.data],
  )
  const reverseCats = useMemo(
    () => new Set<string>(categoriesQuery.data?.reverse_categories ?? []),
    [categoriesQuery.data],
  )
  // a remembered category the league no longer scores falls back to the grid
  // the remembered category, or PTS / the league's first one when it isn't scored here
  const activeCategory: CountingCategory = leagueCats.find(c => c === categoryChoice)
    ?? (leagueCats.includes('PTS') ? 'PTS' : leagueCats[0])
  const regressionQuery = useGetTrendsRegressionQuery(
    { windowDays, baselineSeasons, mode: regressionMode ?? 'season' },
    { skip: !isShooting },
  )

  // The recency window always ends on the latest game day, not wall-clock
  // today — none of the three tab payloads carry that date directly, but
  // GameLogResponse does (window_start + window_days). Borrow it from
  // whichever player is first in the currently active tab's results, only
  // while the custom panel is open, so this doesn't add a request otherwise.
  const anchorSourceId = tab === 'minutes'
    ? minutesQuery.data?.items[0]?.player_id
    : tab === 'usage'
      ? usageQuery.data?.items[0]?.player_id
      : tab === 'categories'
        ? categoriesQuery.data?.items[0]?.player_id
        : regressionQuery.data?.items[0]?.player_id

  const anchorQuery = useGetTrendGameLogQuery(
    { playerId: anchorSourceId ?? 0, windowDays },
    { skip: !customOpen || anchorSourceId === undefined },
  )

  const anchorIso = useMemo(() => {
    const d = anchorQuery.data
    if (!d) return null
    return addDaysIso(d.window_start, d.window_days)
  }, [anchorQuery.data])

  const customMinStartIso = anchorIso ? subDaysIso(anchorIso, MAX_CUSTOM_WINDOW_DAYS) : undefined

  const handleCustomApply = (range: CustomDateRange) => {
    if (!anchorIso) return
    const days = daysBetween(range.start, anchorIso)
    if (days < MIN_CUSTOM_WINDOW_DAYS || days > MAX_CUSTOM_WINDOW_DAYS) {
      setCustomError(`That's ${days} day${days === 1 ? '' : 's'} — pick a start between ${MIN_CUSTOM_WINDOW_DAYS} and ${MAX_CUSTOM_WINDOW_DAYS} days before ${formatShort(anchorIso)}.`)
      return
    }
    setCustomError(null)
    setCustomStartIso(range.start)
    setWindowDays(days)
    setCustomOpen(false)
  }

  const selectPreset = (d: number) => {
    setWindowDays(d)
    setCustomStartIso(null)
    setCustomError(null)
    setCustomOpen(false)
  }

  // Minutes/Usage never return a player under the backend's window-games gate,
  // so a lower "Min games" there would look like it does something and doesn't.
  const minGamesFloor = tab === 'minutes'
    ? minutesQuery.data?.min_window_gp ?? 0
    : tab === 'usage'
      ? usageQuery.data?.min_window_gp ?? 0
      : tab === 'categories'
        ? categoriesQuery.data?.min_window_gp ?? 0
        : 0
  const effectiveMinGames = Math.max(minGames, minGamesFloor)

  const filters: Filters = { nameFilter, position: mobile ? null : position, positions: mobile ? positions : undefined, minG15: effectiveMinGames, ownership, fantasyTeam }

  const gpGates = tab === 'minutes' ? minutesQuery.data : tab === 'usage' ? usageQuery.data : undefined
  const regressionGates = isShooting ? regressionQuery.data : undefined
  const categoryGates = tab === 'categories' ? categoriesQuery.data : undefined
  // Who can appear at all on the active tab — shown above the table always,
  // so the rule stays visible once players start to qualify.
  const eligibilityRule = categoryGates
    ? `Shows players with ${categoryGates.min_season_gp}+ games this season and ${categoryGates.min_window_gp}+ in the last ${windowDays} days, and a change of ${(categoryGates.min_delta[activeCategory] ?? 0).toFixed(1)}+ ${activeCategory} per game, up or down.`
    : gpGates
    ? `Shows players with ${gpGates.min_season_gp}+ games this season and ${gpGates.min_window_gp}+ in the last ${windowDays} days.`
    : regressionGates?.mode === 'form'
      ? `Shows players with ${regressionGates.min_window_attempts}+ shots in the last ${windowDays} days and ${regressionGates.min_baseline_attempts}+ before that.`
      : regressionGates
        ? `Shows players with ${regressionGates.min_season_attempts['3P%']}+ threes, ${regressionGates.min_season_attempts['FT%']}+ free throws or ${regressionGates.min_season_attempts['FG%']}+ field goals attempted this season.`
        : null

  const activeQuery = tab === 'minutes' ? minutesQuery : tab === 'usage' ? usageQuery : tab === 'categories' ? categoriesQuery : regressionQuery

  // No endpoint returns a league-wide game-night count directly, so this
  // approximates it from the loaded data: the most games any single player
  // logged in the window is, in practice, the number of nights the league
  // actually played (a full-minutes player hits every one of them).
  const gameNights = useMemo(() => {
    const items = minutesQuery.data?.items ?? usageQuery.data?.items ?? categoriesQuery.data?.items ?? regressionQuery.data?.items ?? []
    return items.reduce((max, r) => Math.max(max, r.games_last_15d), 0) || null
  }, [minutesQuery.data, usageQuery.data, categoriesQuery.data, regressionQuery.data])

  // Picker choices run from the tab's floor up to the window's game nights —
  // more games than nights played can't exist. With no data yet (early season)
  // fall back to roughly every other day. The saved value is always offered so
  // the select never shows a blank.
  const minGamesCap = Math.max(gameNights ?? Math.ceil(windowDays / 2), effectiveMinGames)
  const minGamesOptions = Array.from({ length: minGamesCap - minGamesFloor + 1 }, (_, i) => minGamesFloor + i)

  const isShootingSeasonTab = tab === 'shooting-season'

  const teamOptions = useMemo(() => {
    const items = minutesQuery.data?.items ?? usageQuery.data?.items ?? categoriesQuery.data?.items ?? regressionQuery.data?.items ?? []
    const names = [...new Set(items.map(i => i.fantasy_status).filter(t => t !== 'FA'))].sort()
    if (!myTeam || !names.includes(myTeam.team_name)) return names
    return [myTeam.team_name, ...names.filter(name => name !== myTeam.team_name)]
  }, [minutesQuery.data, usageQuery.data, categoriesQuery.data, regressionQuery.data, myTeam])

  const customPanel = (
    <>
          {!anchorIso ? (
            <p className="text-xs text-gray-500 dark:text-gray-400 py-2">
              {anchorQuery.isFetching || anchorSourceId === undefined ? 'Loading latest game day…' : 'Could not determine the latest game day.'}
            </p>
          ) : (
            <>
              <DateRangePicker
                seasonStart={customMinStartIso}
                fixedEnd={anchorIso}
                initialStart={customStartIso ?? ''}
                onApply={handleCustomApply}
              />
              {customError && <p className="mt-1 text-xs text-red-600 dark:text-red-400">⚠ {customError}</p>}
            </>
          )}
    </>
  )

  if (mobile) {
    return (
      <MobileTrends
        tab={tab}
        setTab={setTab}
        isLoading={activeQuery.isLoading}
        errorMessage={activeQuery.error ? getErrorMessage(activeQuery.error, 'Failed to load trends data.') : null}
        filters={filters}
        setSearch={setNameFilter}
        positions={positions}
        setPositions={setPositions}
        setOwnership={(key) => { setOwnership(key); if (key === 'fa') setFantasyTeam(null) }}
        fantasyTeam={fantasyTeam}
        setFantasyTeam={(t) => { setFantasyTeam(t); if (t) setOwnership('all') }}
        teamOptions={teamOptions}
        myTeamName={myTeam?.team_name}
        minGames={minGames}
        setMinGames={setMinGames}
        minGamesFloor={minGamesFloor}
        minGamesOptions={minGamesOptions}
        windowDays={windowDays}
        customStartIso={customStartIso}
        selectPreset={selectPreset}
        customOpen={customOpen}
        toggleCustom={() => setCustomOpen(o => !o)}
        customPanel={customPanel}
        gameNights={gameNights}
        eligibilityRule={eligibilityRule}
        isShootingSeasonTab={isShootingSeasonTab}
        minutes={minutesQuery.data?.items}
        usage={usageQuery.data?.items}
        categories={categoriesQuery.data?.items}
        leagueCats={leagueCats}
        reverseCats={reverseCats}
        activeCategory={activeCategory}
        setCategory={setCategoryChoice}
        regression={regressionQuery.data}
        isShooting={isShooting}
        isFormTab={isFormTab}
        baselineSeasons={baselineSeasons}
        setBaselineSeasons={setBaselineSeasons}
      />
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4">
      <div className="max-w-screen-2xl mx-auto">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-1">📈 Trends</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">Whose situation just changed — minutes, usage, scoring categories, shooting. Click any player for their game-by-game chart.</p>

        <div className="bg-white dark:bg-gray-800 rounded-xl shadow p-4 sm:p-4 mb-6 space-y-4">
          {/* mobile: one control group per full-width row, buttons stretched to a
              common edge; desktop keeps the flowing single row */}
          <div className="grid grid-cols-2 gap-x-2 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-2 sm:gap-y-3 sm:items-center">
            {/* five tabs overflow one row at 390px, so mobile gets a 2-column grid, the odd last tab full width */}
            <div className="col-span-2 grid grid-cols-2 sm:flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-xs sm:text-sm">
              {TABS.map(([key, label, help]) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  title={help}
                  className={`px-3 py-2 sm:py-1.5 whitespace-nowrap last:col-span-2 ${tab === key ? 'bg-blue-600 text-white' : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              type="text"
              placeholder="Search player…"
              value={nameFilter}
              onChange={e => setNameFilter(e.target.value)}
              className="px-2 py-2 sm:py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 text-sm sm:min-w-[150px]"
            />
            <select
              value={position ?? ''}
              onChange={e => setPosition(e.target.value || null)}
              className="px-2 py-2 sm:py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 text-sm"
            >
              <option value="">All positions</option>
              {ALL_POSITIONS.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <span className="hidden sm:block flex-1" />
            <div className="col-span-2 flex flex-wrap items-center gap-2">
              {isShootingSeasonTab && (
                <span className="text-xs text-gray-400 dark:text-gray-500 whitespace-nowrap">Activity window</span>
              )}
              <div
                className={`flex rounded-lg border overflow-hidden text-xs sm:text-sm ${isShootingSeasonTab ? 'border-gray-200 dark:border-gray-700 opacity-70' : 'border-gray-300 dark:border-gray-600'}`}
                title={isShootingSeasonTab
                  ? "Doesn't change who is flagged or the Season% / baseline numbers. Only sets the G column, the Min games filter, and the highlighted stretch in the player chart."
                  : 'Recency window for the G column and eligibility filter'}
              >
                {WINDOW_OPTIONS.map(d => (
                  <button
                    key={d}
                    onClick={() => selectPreset(d)}
                    className={`flex-1 sm:flex-none px-2.5 py-2 sm:py-1.5 whitespace-nowrap ${!customStartIso && windowDays === d ? 'bg-blue-600 text-white' : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}
                  >
                    {d}d
                  </button>
                ))}
                <button
                  onClick={() => setCustomOpen(o => !o)}
                  title="Pick a custom start date — the window always ends on the latest game day"
                  className={`flex-1 sm:flex-none px-2.5 py-2 sm:py-1.5 whitespace-nowrap ${customStartIso ? 'bg-blue-600 text-white' : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}
                >
                  📆 Custom
                </button>
              </div>
              {customStartIso && !customOpen && (
                <span className="text-xs text-gray-600 dark:text-gray-300 whitespace-nowrap">
                  since {formatShort(customStartIso)} · {windowDays} days
                </span>
              )}
              {gameNights !== null && (
                <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">{gameNights} game nights</span>
              )}
            </div>
            {!isShootingSeasonTab && windowDays < 10 && (
              <p className="col-span-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg px-2.5 py-1.5">
                ⚠ Short window ({windowDays}d) — most rows will be based on very few games and marked <span className="font-semibold">partial</span>.
              </p>
            )}
            {customOpen && <div className="col-span-2">{customPanel}</div>}
            <div className="col-span-2 flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-xs sm:text-sm" title="Which players to show: everyone, free agents only, or rostered only">
              {OWNERSHIP_OPTIONS.map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => { setOwnership(key); if (key === 'fa') setFantasyTeam(null) }}
                  className={`flex-1 sm:flex-none px-2.5 py-2 sm:py-1.5 whitespace-nowrap ${ownership === key ? 'bg-blue-600 text-white' : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <select
              value={fantasyTeam ?? ''}
              onChange={e => { setFantasyTeam(e.target.value || null); if (e.target.value) setOwnership('all') }}
              title="Show only players on one fantasy team"
              className="col-span-2 px-2 py-2 sm:py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 text-sm sm:max-w-[170px]"
            >
              <option value="">All fantasy teams</option>
              {teamOptions.map(t => (
                <option key={t} value={t}>{fantasyTeamOptionLabel(t, t === myTeam?.team_name)}</option>
              ))}
            </select>
            <label className="col-span-2 flex items-center gap-1.5 text-xs sm:text-sm text-gray-600 dark:text-gray-300">
              <span className="w-[72px] sm:w-auto shrink-0">Min games</span>
              <select
                value={effectiveMinGames}
                onChange={e => setMinGames(Number(e.target.value))}
                title={minGamesFloor > 0
                  ? `Fewest games in the last ${windowDays} days (at least ${minGamesFloor} here)`
                  : `Fewest games in the last ${windowDays} days`}
                className="flex-1 sm:flex-none px-2 py-2 sm:py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 text-sm"
              >
                {minGamesOptions.map(n => <option key={n} value={n}>{n === 0 ? 'Any' : `${n}+`}</option>)}
              </select>
            </label>
            {tab === 'categories' && (
              <div className="col-span-2 sm:basis-full flex items-center gap-1.5 overflow-x-auto sm:flex-wrap" role="group" aria-label="Category">
                <span className="shrink-0 text-xs sm:text-sm text-gray-600 dark:text-gray-300 mr-1">Category</span>
                {leagueCats.map(c => (
                  <button
                    key={c}
                    onClick={() => setCategoryChoice(c)}
                    title={`Players whose ${c} per game moved`}
                    className={`shrink-0 px-2.5 py-2 sm:py-1.5 rounded-lg border text-xs sm:text-sm whitespace-nowrap ${activeCategory === c ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-600'}`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
            {isShooting && (
              <label
                className="col-span-2 flex flex-col items-stretch gap-1 sm:flex-row sm:items-center sm:gap-1.5 sm:ml-4 text-xs sm:text-sm text-gray-600 dark:text-gray-300"
                title={isFormTab
                  ? 'What the last-N-days window is judged against. Whichever past seasons you pick are pooled with this season up to the start of the window — never the window itself.'
                  : "Which past seasons this season's shooting is measured against."}
              >
                <span className="shrink-0">Baseline</span>
                <div className="flex flex-1 sm:flex-none rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-xs sm:text-sm">
                  {(isFormTab ? FORM_BASELINE_OPTIONS : BASELINE_OPTIONS).map(([value, label, help]) => (
                    <button
                      key={value}
                      onClick={() => setBaselineSeasons(value)}
                      title={help}
                      className={`flex-1 sm:flex-none px-2.5 py-2 sm:py-1.5 whitespace-nowrap ${baselineSeasons === value ? 'bg-blue-600 text-white' : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </label>
            )}
          </div>

          {activeQuery.isLoading && <LoadingSpinner />}
          {activeQuery.error && <ErrorMessage message={getErrorMessage(activeQuery.error, 'Failed to load trends data.')} />}

          {!activeQuery.isLoading && !activeQuery.error && (
            <>
              {eligibilityRule && <p className="text-xs text-gray-500 dark:text-gray-400">{eligibilityRule}</p>}
              {tab === 'minutes' && minutesQuery.data && <MinutesTable items={minutesQuery.data.items} filters={filters} windowDays={windowDays} />}
              {tab === 'usage' && usageQuery.data && <UsageTable items={usageQuery.data.items} filters={filters} windowDays={windowDays} />}
              {tab === 'categories' && categoriesQuery.data && (
                <CategoryTable key={activeCategory} items={categoriesQuery.data.items} cat={activeCategory} cats={leagueCats} reverse={reverseCats} filters={filters} windowDays={windowDays} />
              )}
              {isShooting && regressionQuery.data && (
                <RegressionTable
                  key={regressionQuery.data.mode}
                  items={regressionQuery.data.items}
                  filters={filters}
                  windowDays={windowDays}
                  baselineSeasons={regressionQuery.data.baseline_seasons}
                  mode={regressionQuery.data.mode}
                  normalSigma={regressionQuery.data.normal_range_sigma}
                  shotLayer={regressionQuery.data.shot_layer}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
