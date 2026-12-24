import {
  DEPTH_EXCLUDE_STATUSES,
  type useNbaDepthChart,
} from '../../hooks/useNbaDepthChart'
import type { DepthChartPosition } from '../../types/api'
import { countInjuryHiddenPlayers } from '../../utils/depthChartHiddenCount'
import { Button, ChipRow, FilterGroup } from '../../ui'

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
      className={`inline-flex cursor-pointer items-center gap-2 py-[0.15rem] text-left focus-visible:rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${className}`}
      onClick={() => onChange(!checked)}
    >
      <span className="text-compact font-semibold whitespace-nowrap text-ink-3">Hide duplicates</span>
      <span
        aria-hidden="true"
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:shadow-[0_1px_2px_rgb(0_0_0/0.15)] after:transition-transform ${
          checked ? 'bg-inverse after:translate-x-4 after:bg-on-inverse' : 'bg-track-3 after:bg-white'
        }`}
      />
    </button>
  )
}

function StatusFilterChip({
  status,
  active,
  onToggle,
  className = 'px-[0.65rem] py-[0.3rem] text-compact/[1.25]',
}: {
  status: string
  active: boolean
  onToggle: () => void
  className?: string
}) {
  return (
    <Button
      variant="plain"
      size="bare"
      aria-pressed={active}
      title={`${active ? 'Show' : 'Hide'} ${status}`}
      className={`cursor-pointer rounded-full border font-semibold focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${className} ${
        active
          ? 'border-inverse bg-inverse text-on-inverse! hover:border-ink hover:bg-ink'
          : 'border-line-strong bg-surface text-ink-3! hover:border-mark hover:bg-sunken'
      }`}
      onClick={onToggle}
    >
      {status}
    </Button>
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
      <div className="my-2.5 mb-3 flex min-w-0 flex-col gap-2.5">
        <FilterGroup label="Hide injury status">
          <ChipRow label="Hide injury status from depth chart" className="grid! w-full flex-none! grid-cols-4 gap-1! overflow-visible!">
            {DEPTH_EXCLUDE_STATUSES.map((status) => (
              <StatusFilterChip
                key={status}
                status={status}
                active={excludedStatuses.has(status)}
                onToggle={() => toggleStatus(status)}
                className="min-h-8.5 w-full min-w-0 px-1 text-center text-[clamp(10px,2.85vw,13px)]/[1.25] whitespace-nowrap"
              />
            ))}
          </ChipRow>
        </FilterGroup>
        <HideDuplicatesToggle
          checked={removeDuplicates}
          onChange={setRemoveDuplicates}
          className="w-full justify-between px-0.5 pt-1 pb-0!"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          {summary ? <span className="mr-meta">{summary}</span> : <span />}
          {filtersOn ? (
            <button type="button" className="cursor-pointer py-1 text-xs/normal font-semibold text-mr-primary!" onClick={onClear}>
              Reset
            </button>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div role="group" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-card pb-3" aria-label="Depth chart filters">
      <span className="text-compact font-semibold whitespace-nowrap text-muted">Hide</span>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5" role="group" aria-label="Hide injury status">
        {statusChips}
      </div>
      <span className="h-5 w-px shrink-0 bg-track" aria-hidden="true" />
      {dupControl}
      <div className="ml-auto inline-flex flex-wrap items-center gap-2.5 max-sm:ml-0 max-sm:w-full max-sm:justify-between">
        {summary ? <span className="text-xs/normal font-medium text-muted">{summary}</span> : null}
        {filtersOn ? (
          <button type="button" className="cursor-pointer text-xs/normal font-semibold text-link hover:underline" onClick={onClear}>
            Reset
          </button>
        ) : null}
      </div>
    </div>
  )
}