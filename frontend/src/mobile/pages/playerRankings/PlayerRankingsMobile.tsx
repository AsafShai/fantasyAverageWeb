import { useMemo, useRef, useState, type ReactNode } from 'react'
import { CoverageNotice } from '../../../components/DateRangePicker'
import { HideColumns } from '../../../components/playerRankings/HideColumns'
import type { RankingColumnGroup } from '../../../components/playerRankings/rankingColumns'
import { METRIC_GLOSSARY } from '../../../constants/metricGlossary'
import { formatShort } from '../../../utils/dateRange'
import { useWeightDraft } from '../../../hooks/useWeightDraft'
import { CATEGORY_LABELS, type RankedPlayer, type RankingCategory } from '../../../utils/playerRankings'
import type { CustomDateRange, Team, TimePeriod } from '../../../types/api'
import { ActiveFilterChips, PhoneButton, DataTable, FilterSearchInput, FiltersButton, PeriodChips, Segmented, useSheetHistory } from '../../../ui'
import { PlayerRankingsFilters } from './PlayerRankingsFilters'
import { activeFilterChips, type RankingsFilters } from './filters'
import { buildRankingsMobileColumns } from '../../../components/playerRankings/rankingsMobileColumns'
import { playerRankKey, rankingTexts, type RankedRow } from '../../../components/playerRankings/rankingsTableShared'
import type { LockedPlayer } from '../../../components/playerRankings/rankingLocks'
import './playerRankings.css'

export type { RankedRow }

type Mode = 'totals' | 'per_game'
type Weights = Record<RankingCategory, number>

/**
 * Everything the phone view needs from the page. PlayerRankings keeps all the
 * state and the ranking maths; this component only lays it out.
 */
export interface PlayerRankingsMobileProps {
  search: string
  onSearchChange: (value: string) => void
  searchActive: boolean
  searchSummary: string
  extraCount: number
  hasCalculated: boolean
  rows: RankedRow[]
  lockedOnly: boolean
  lockSettings: ReactNode
  lockControls: ReactNode
  onToggleLock?: (player: LockedPlayer) => void
  loadMessage?: string
  /** True once category weights differ from 1. Adds the Gain column. */
  showGain?: boolean
  sortCol: string
  sortAsc: boolean
  onSort: (col: string, asc: boolean) => void
  calcMode: Mode
  onCalcMode: (m: Mode) => void
  displayMode: Mode
  onDisplayMode: (m: Mode) => void
  period: TimePeriod
  onPeriod: (p: TimePeriod) => void
  customRange: CustomDateRange | null
  onCustomRange: (r: CustomDateRange | null) => void
  actualStart?: string | null
  actualEnd?: string | null
  filters: RankingsFilters
  teams: Team[]
  myTeamId: number | null
  isMyTeam: (teamId: number) => boolean
  categories: RankingCategory[]
  weights: Weights
  onWeights: (w: Weights) => void
  sliderResetKey: number
  playersLoaded: number
  onReset: () => void
  isPunted: (cat: RankingCategory) => boolean
  fantasyAbbrev: (teamId: number) => string
  minutesText: (r: RankedPlayer) => string
  rawText: (r: RankedPlayer, cat: RankingCategory) => string
  columnGroups: RankingColumnGroup[]
  hiddenColumns: ReadonlySet<string>
  onToggleColumn: (id: string) => void
  onSetColumnsHidden: (ids: string[], hide: boolean) => void
  onShowAllColumns: () => void
}

const MODES = [
  { value: 'totals', label: 'Totals' },
  { value: 'per_game', label: 'Per Game' },
] as const

const label = (cat: RankingCategory) => CATEGORY_LABELS[cat] ?? cat

export default function PlayerRankingsMobile(p: PlayerRankingsMobileProps) {
  const filtersSheet = useSheetHistory('filters')
  const chips = activeFilterChips(p.filters, p.teams)
  const [explain, setExplain] = useState(false)
  const resultsRef = useRef<HTMLDivElement>(null)
  const empty = p.hasCalculated && p.rows.length === 0

  const columns = buildRankingsMobileColumns({
    showGain: p.showGain,
    displayMode: p.displayMode,
    categories: p.categories,
    isPunted: p.isPunted,
    fantasyAbbrev: p.fantasyAbbrev,
    minutesText: p.minutesText,
    rawText: p.rawText,
    hiddenColumns: p.hiddenColumns,
    onToggleLock: p.onToggleLock,
  })

  const { categories, displayMode, fantasyAbbrev } = p
  const texts = useMemo(() => rankingTexts(categories, displayMode, fantasyAbbrev), [categories, displayMode, fantasyAbbrev])

  return (
    <div className="mr-page mr-pr">
      <header className="mr-pr-heading">
        <h1 className="mr-h1">Player Rankings</h1>
        <div className="pr-header-actions">
          {p.lockSettings}
          <FiltersButton activeCount={chips.length} onOpenFilters={filtersSheet.show} filtersOpen={filtersSheet.open} />
        </div>
      </header>
      <ActiveFilterChips
        active={chips.map((c) => ({ key: c.key, label: c.label, onRemove: c.clear }))}
        onOpen={filtersSheet.show}
      />

      <div className="mr-two">
        <div className="mr-pr-lab">
          <span className="mr-meta">Calc mode</span>
          <Segmented size="sm" label="Calc mode" className="mr-pr-calc" options={MODES} value={p.calcMode} onChange={p.onCalcMode} />
        </div>
        <div className="mr-pr-lab">
          <span className="mr-meta">Display mode</span>
          <Segmented size="sm" label="Display mode" className="mr-pr-disp" options={MODES} value={p.displayMode} onChange={p.onDisplayMode} />
        </div>
      </div>

      <PeriodChips value={p.period} onChange={p.onPeriod} customRange={p.customRange} onCustomRangeChange={p.onCustomRange} showLastNight />

      {p.actualStart && p.actualEnd && (
        <span className="mr-meta">
          Showing {p.actualStart === p.actualEnd ? formatShort(p.actualStart) : `${formatShort(p.actualStart)} – ${formatShort(p.actualEnd)}`}
        </span>
      )}

      <details className="mr-card mr-pr-weights" open>
        <summary className="mr-h2">Category weights</summary>
        <WeightRows key={p.sliderResetKey} categories={p.categories} initialWeights={p.weights} onCommit={p.onWeights} />
        <div className="mr-pr-foot">
          <span className="mr-meta">
            {p.playersLoaded} players loaded · <span className="mr-pr-blue">Blue</span> = calc mode ·{' '}
            <span className="mr-pr-purple">Purple</span> = display mode · everything updates live
          </span>
          <PhoneButton size="sm" onClick={p.onReset}>Reset</PhoneButton>
        </div>
      </details>

      {p.period === 'last_night' && (
        <p className="mr-meta" data-testid="last-night-note">
          Z here compares that night's players with each other. Box Scores measures the same game against the season.
        </p>
      )}

      {p.period === 'custom' && p.customRange && (
        <CoverageNotice
          requestedStart={p.customRange.start}
          requestedEnd={p.customRange.end}
          actualStart={p.actualStart ?? undefined}
          actualEnd={p.actualEnd ?? undefined}
        />
      )}

      <div className="mr-frow">
        <FilterSearchInput search={p.search} onSearchChange={p.onSearchChange} />
      </div>
      {p.searchActive && p.hasCalculated && !p.lockedOnly && !p.loadMessage && (
        <p className="mr-meta mr-pr-tight" aria-live="polite">
          {p.searchSummary}{p.extraCount > 0 && ` · ${p.extraCount} locked also shown`}
          {p.rows.length > 0 && (
            <>
              {' · '}
              <button type="button" className="mr-link mr-pr-inline" onClick={() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                View results ↓
              </button>
            </>
          )}
        </p>
      )}

      <HideColumns
        groups={p.columnGroups}
        hidden={p.hiddenColumns}
        onToggle={p.onToggleColumn}
        onSetHidden={p.onSetColumnsHidden}
        onShowAll={p.onShowAllColumns}
      />

      {p.lockControls}
      {p.loadMessage && <p className="pr-lock-load" role="status">{p.loadMessage}</p>}

      {empty && (
        <p className="mr-pr-empty">
          {p.searchActive ? (
            <>
              No players match “{p.search.trim()}” with the current filters.{' '}
              <button type="button" className="mr-link mr-pr-inline" onClick={() => p.onSearchChange('')}>Clear search</button>
            </>
          ) : 'No players match the current filters.'}
        </p>
      )}

      {p.hasCalculated && p.rows.length > 0 && (
        <div ref={resultsRef} className="mr-pr-results">
          <DataTable
            caption="Player rankings"
            className="mr-pr-table"
            columns={columns}
            rows={p.rows}
            windowTexts={texts}
            rowKey={({ ranked }) => playerRankKey(ranked.player)}
            sort={{ key: p.sortCol, dir: p.sortAsc ? 'asc' : 'desc' }}
            onSortChange={(s) => p.onSort(s.key, s.dir === 'asc')}
            isHighlighted={({ ranked }) => ranked.player.team_id !== 0 && p.isMyTeam(ranked.player.team_id)}
          />
        </div>
      )}

      <button type="button" className="mr-link" aria-expanded={explain} onClick={() => setExplain((e) => !e)}>
        ⓘ Explain: {METRIC_GLOSSARY.totalZ.title}
      </button>
      {explain && (
        <div className="mr-card mr-pr-explain">
          <span className="mr-h2">{METRIC_GLOSSARY.totalZ.title}</span>
          <span>{METRIC_GLOSSARY.totalZ.body}</span>
          {METRIC_GLOSSARY.totalZ.formula && <code>{METRIC_GLOSSARY.totalZ.formula}</code>}
        </div>
      )}

      <PlayerRankingsFilters
        open={filtersSheet.open}
        onClose={filtersSheet.hide}
        filters={p.filters}
        teams={p.teams}
        myTeamId={p.myTeamId}
        isMyTeam={p.isMyTeam}
      />
    </div>
  )
}

function WeightRows({ categories, initialWeights, onCommit }: {
  categories: RankingCategory[]
  initialWeights: Weights
  onCommit: (w: Weights) => void
}) {
  const { weights, isPunted, slide, togglePunt } = useWeightDraft(initialWeights, onCommit)
  return (
    <div className="mr-pr-wlist">
      {categories.map((cat) => {
        const punted = isPunted(cat)
        return (
          <div key={cat} className={`mr-pr-wrow ${punted ? 'mr-pr-wpunt' : ''}`.trim()}>
            <b>{label(cat)}</b>
            <input
              type="range"
              min={0}
              max={2}
              step={0.1}
              aria-label={`${label(cat)} weight`}
              value={punted ? 0 : weights[cat]}
              disabled={punted}
              onChange={(e) => slide(cat, Number(e.target.value))}
            />
            <span className="mr-pr-wv">{punted ? '—' : weights[cat].toFixed(1)}</span>
            <button type="button" className="mr-pr-punt" aria-pressed={punted} onClick={() => togglePunt(cat)}>
              {punted ? 'PUNT' : 'punt'}
            </button>
          </div>
        )
      })}
    </div>
  )
}
