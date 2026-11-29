import {
  DEPTH_EXCLUDE_STATUSES,
  type useNbaDepthChart,
} from '../../hooks/useNbaDepthChart'
import type { DepthChartPosition } from '../../types/api'
import { countInjuryHiddenPlayers } from '../../utils/depthChartHiddenCount'
import { ChipRow, FilterGroup } from '../../mobile/ui'
import './depthChartExclude.css'

type DepthChartFilterState = Pick<
  ReturnType<typeof useNbaDepthChart>,
  'excludedStatuses' | 'toggleStatus' | 'removeDuplicates' | 'setRemoveDuplicates'
>

function hasActiveFilters(excludedStatuses: Set<string>, removeDuplicates: boolean) {
  return excludedStatuses.size > 0 || removeDuplicates
}

function HideDuplicatesToggle({
  checked,
  onChange,
  className = '',
}: {
  checked: boolean
  onChange: (next: boolean) => void
  className?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label="Hide duplicates"
      title="Keep each player in their highest slot only"
      className={`dc-filter-toggle${checked ? ' dc-filter-toggle--on' : ''} ${className}`.trim()}
      onClick={() => onChange(!checked)}
    >
      <span className="dc-filter-toggle-label">Hide duplicates</span>
      <span className="dc-filter-toggle-track" aria-hidden="true" />
    </button>
  )
}

function StatusFilterChip({
  status,
  active,
  onToggle,
  className = '',
}: {
  status: string
  active: boolean
  onToggle: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={`${active ? 'Show' : 'Hide'} ${status}`}
      className={`dc-filter-chip${active ? ' dc-filter-chip--on' : ''} ${className}`.trim()}
      onClick={onToggle}
    >
      {status}
    </button>
  )
}

interface DepthChartExcludeFiltersProps extends DepthChartFilterState {
  variant: 'desktop' | 'mobile'
  positions: DepthChartPosition[]
  onClear: () => void
}

export default function DepthChartExcludeFilters({
  variant,
  positions,
  excludedStatuses,
  toggleStatus,
  removeDuplicates,
  setRemoveDuplicates,
  onClear,
}: DepthChartExcludeFiltersProps) {
  const hiddenCount = countInjuryHiddenPlayers(positions, excludedStatuses)
  const filtersOn = hasActiveFilters(excludedStatuses, removeDuplicates)

  const summary =
    hiddenCount > 0
      ? `${hiddenCount} hidden`
      : removeDuplicates
        ? 'Duplicates hidden'
        : null

  const statusChips = DEPTH_EXCLUDE_STATUSES.map((status) => (
    <StatusFilterChip
      key={status}
      status={status}
      active={excludedStatuses.has(status)}
      onToggle={() => toggleStatus(status)}
    />
  ))

  const dupControl = (
    <HideDuplicatesToggle checked={removeDuplicates} onChange={setRemoveDuplicates} />
  )

  if (variant === 'mobile') {
    return (
      <div className="mr-nba-depth-filters">
        <FilterGroup label="Hide injury status">
          <ChipRow label="Hide injury status from depth chart" wrap className="mr-nba-depth-filter-chips">
            {DEPTH_EXCLUDE_STATUSES.map((status) => (
              <StatusFilterChip
                key={status}
                status={status}
                active={excludedStatuses.has(status)}
                onToggle={() => toggleStatus(status)}
              />
            ))}
          </ChipRow>
        </FilterGroup>
        <HideDuplicatesToggle
          checked={removeDuplicates}
          onChange={setRemoveDuplicates}
          className="mr-nba-depth-dup-toggle"
        />
        <div className="mr-nba-depth-filter-foot">
          {summary ? <span className="mr-meta">{summary}</span> : <span />}
          {filtersOn ? (
            <button type="button" className="mr-nba-depth-filter-clear" onClick={onClear}>
              Reset
            </button>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div className="dc-exclude-bar" aria-label="Depth chart filters">
      <span className="dc-exclude-label">Hide</span>
      <div className="dc-exclude-chips" role="group" aria-label="Hide injury status">
        {statusChips}
      </div>
      <span className="dc-exclude-sep" aria-hidden="true" />
      {dupControl}
      <div className="dc-exclude-meta">
        {summary ? <span className="dc-exclude-summary">{summary}</span> : null}
        {filtersOn ? (
          <button type="button" className="dc-exclude-clear" onClick={onClear}>
            Reset
          </button>
        ) : null}
      </div>
    </div>
  )
}