import { useState } from 'react'
import { useMyTeam } from '../../context/MyTeamContext'
import type { PlayersPage } from '../../hooks/usePlayersPage'
import type { ComparisonOperator, PlayerStatKey, StatFilter } from '../../types/api'
import { Chip, PositionFilter, SearchInput } from '../../ui'
import { formatShort } from '../../utils/dateRange'
import { OPERATOR_OPTIONS, POSITIONS, STATUS_OPTIONS, STAT_OPTIONS, operatorLabel } from '../../utils/playerList'
import { parseStatFilterValue } from '../../utils/statFilter'
import { SCHEDULE_HORIZONS } from '../PlayerWeekColumns'
import { SlateOptions } from '../SlateOptions'
import TimePeriodSelector from '../TimePeriodSelector'
import { FantasyTeamSelect } from './FantasyTeamSelect'
import '../../mobile/pages/playerRankings/playerRankings.css'

/** Everything above the desktop Players table: view, period, filters and search. */
export function PlayersFilterCard({
  filters,
  setFilters,
  teams,
  tableMode,
  setTableMode,
  showAverages,
  setShowAverages,
  timePeriod,
  setTimePeriod,
  customRange,
  setCustomRange,
  scheduleHorizon,
  setScheduleHorizon,
  slateDate,
  isLoading,
  setSlateDate,
  upcomingDates,
  pastDates,
  currentSlateDate,
  slateUsable,
  playingOnSlateOnly,
  setPlayingOnSlateOnly,
  integerMode,
  setIntegerMode,
  actualStart,
  actualEnd,
  players,
}: PlayersPage) {
  const { myTeamId, isMyTeam } = useMyTeam()
  const [statFilter, setStatFilter] = useState<Partial<Omit<StatFilter, 'value'>>>({})
  // Kept as typed, so a 0 shows and an emptied box is not NaN.
  const [valueText, setValueText] = useState('')

  const filterValue = parseStatFilterValue(valueText)
  const canAddFilter = !!statFilter.stat && !!statFilter.operator && filterValue !== null

  const addStatFilter = () => {
    if (!statFilter.stat || !statFilter.operator || filterValue === null) return
    setFilters({
      ...filters,
      stat_filters: [...(filters.stat_filters || []), { stat: statFilter.stat, operator: statFilter.operator, value: filterValue }]
    })
    setStatFilter({})
    setValueText('')
  }

  const removeStatFilter = (index: number) => {
    const newFilters = filters.stat_filters?.filter((_, i) => i !== index)
    setFilters({ ...filters, stat_filters: newFilters })
  }

  const toggleStatus = (status: string) => {
    const current = filters.status ?? []
    const next = current.includes(status) ? current.filter((item) => item !== status) : [...current, status]
    setFilters({ ...filters, status: next })
  }

  const resetFilters = () => {
    setFilters({ search: '', positions: [], status: [], team_id: null, stat_filters: [] })
    setStatFilter({})
    setValueText('')
  }

  const teamId = filters.team_id === undefined ? null : filters.team_id

  return (
    <section className="pr-filters mr-root" aria-label="Player filters">
      <div className="pr-rank">
        <div className="pr-mode">
          <span className="pr-label">View</span>
          <div className="mr-seg mr-sm mr-fit mr-pr-calc" role="group" aria-label="View">
            <button type="button" className="mr-seg-btn" aria-pressed={tableMode === 'stats'} onClick={() => setTableMode('stats')}>Stats</button>
            <button type="button" className="mr-seg-btn" aria-pressed={tableMode === 'schedule'} onClick={() => setTableMode('schedule')}>Schedule</button>
          </div>
        </div>
        {tableMode !== 'schedule' && (
          <div className="pr-mode">
            <span className="pr-label">Display</span>
            <div className="mr-seg mr-sm mr-fit mr-pr-disp" role="group" aria-label="Display">
              <button type="button" className="mr-seg-btn" aria-pressed={showAverages} onClick={() => setShowAverages(true)}>Per Game</button>
              <button type="button" className="mr-seg-btn" aria-pressed={!showAverages} onClick={() => setShowAverages(false)}>Totals</button>
            </div>
          </div>
        )}
        <button type="button" className="pr-reset" onClick={resetFilters}>Reset</button>
      </div>

      <div className="pr-block">
        <span className="pr-label">{tableMode === 'schedule' ? 'Horizon' : 'Period'}</span>
        <div className="pr-period-line">
          {tableMode === 'schedule' ? (
            <div className="pr-period" role="group" aria-label="Schedule horizon">
              {SCHEDULE_HORIZONS.map((days) => (
                <button
                  key={days}
                  type="button"
                  aria-pressed={scheduleHorizon === days}
                  className={`pr-period-btn${scheduleHorizon === days ? ' pr-period-on' : ''}`}
                  onClick={() => setScheduleHorizon(days)}
                >
                  {days} days
                </button>
              ))}
            </div>
          ) : (
            <TimePeriodSelector appearance="plain" value={timePeriod} onChange={setTimePeriod} customRange={customRange} onCustomRangeChange={setCustomRange} />
          )}
          {tableMode !== 'schedule' && actualStart && actualEnd && (
            <p className="pr-range">
              Showing {actualStart === actualEnd ? formatShort(actualStart) : `${formatShort(actualStart)} – ${formatShort(actualEnd)}`}
            </p>
          )}
        </div>
      </div>

      <div className="pr-players">
        <PositionFilter
          options={POSITIONS}
          selected={filters.positions ?? []}
          onChange={(positions) => setFilters({ ...filters, positions })}
        />
        <div className="pr-field">
          <span className="pr-label">Status</span>
          <div className="mr-chips mr-wrap" role="group" aria-label="Status">
            {STATUS_OPTIONS.map((status) => (
              <Chip
                key={status.value}
                selected={filters.status?.includes(status.value) || false}
                onClick={() => toggleStatus(status.value)}
              >
                {status.label}
              </Chip>
            ))}
          </div>
        </div>
        <div className="pr-fantasy-menu">
          <span className="pr-label">Fantasy team</span>
          <FantasyTeamSelect
            value={teamId}
            onChange={(next) => setFilters({ ...filters, team_id: next })}
            teams={teams ?? []}
            myTeamId={myTeamId}
            isMyTeam={isMyTeam}
          />
        </div>
        <label className="pr-field" title="Pick a game day. Past dates (debug) show that slate with current player state.">
          <span className="pr-label">Slate</span>
          <select
            aria-label="Slate"
            value={slateDate}
            onChange={(e) => setSlateDate(e.target.value)}
            className="pr-select h-8.5 min-w-37 max-w-60 px-2"
          >
            <SlateOptions value={slateDate} current={currentSlateDate} upcoming={upcomingDates} past={pastDates} />
          </select>
        </label>
        <div className="pr-field">
          <span className="pr-label">Playing</span>
          <button
            type="button"
            className="mr-chip"
            aria-pressed={playingOnSlateOnly}
            disabled={!slateUsable}
            title="Keep only players whose NBA team plays on the selected slate."
            onClick={() => setPlayingOnSlateOnly(!playingOnSlateOnly)}
          >
            Only playing on slate
          </button>
        </div>
        <div className="pr-field">
          <span className="pr-label">Projections</span>
          <button
            type="button"
            className="mr-chip"
            aria-pressed={integerMode}
            onClick={() => setIntegerMode(!integerMode)}
          >
            Integer projections
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <label className="pr-field">
          <span className="pr-label">Stat</span>
          <select
            aria-label="Filter by stat"
            className="pr-select h-8.5 min-w-37 max-w-60 px-2"
            value={statFilter.stat || ''}
            onChange={(e) => {
              const v = e.target.value
              setStatFilter({ ...statFilter, stat: v === '' ? undefined : (v as PlayerStatKey) })
            }}
          >
            <option value="">Filter by stat</option>
            {STAT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="pr-field">
          <span className="pr-label">Operator</span>
          <select
            aria-label="Operator"
            className="pr-select h-8.5 min-w-37 max-w-60 px-2"
            value={statFilter.operator || ''}
            onChange={(e) => {
              const v = e.target.value
              setStatFilter({ ...statFilter, operator: v === '' ? undefined : (v as ComparisonOperator) })
            }}
          >
            <option value="">Select operator</option>
            {OPERATOR_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="pr-field">
          <span className="pr-label">Value</span>
          <input
            type="number"
            step="0.1"
            placeholder="Value"
            aria-label="Value"
            value={valueText}
            onChange={(e) => setValueText(e.target.value)}
            className="pr-num w-22!"
          />
        </label>
        <button type="button" className="pr-add self-end" onClick={addStatFilter} disabled={!canAddFilter}>Add Filter</button>
      </div>

      {filters.stat_filters && filters.stat_filters.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {filters.stat_filters.map((filter, idx) => (
            <Chip key={`${filter.stat}-${filter.operator}-${filter.value}-${idx}`} removable onClick={() => removeStatFilter(idx)}>
              {filter.stat.toUpperCase()} {operatorLabel(filter.operator)} {filter.value}
            </Chip>
          ))}
        </div>
      )}

      <div className="pr-top-search">
        <SearchInput
          value={filters.search || ''}
          onChange={(search) => setFilters({ ...filters, search })}
          label="Search players"
          placeholder="Search players..."
          className="pr-search w-full"
        />
        <p className="pr-search-note">{isLoading ? 'Loading players…' : <>Showing {players.length} players</>}</p>
      </div>
    </section>
  )
}
