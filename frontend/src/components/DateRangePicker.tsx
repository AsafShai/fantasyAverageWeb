import { useId, useState } from 'react'
import type { CustomDateRange } from '../types/api'
import { validateDateRange, formatShort, todayIso } from '../utils/dateRange'
import { Card, Button, Notice, TextInput } from '../ui'

interface DateRangePickerProps {
  seasonStart?: string | null
  today?: string
  initialStart?: string
  initialEnd?: string
  fixedEnd?: string
  onApply: (range: CustomDateRange) => void
}

const DateRangePicker: React.FC<DateRangePickerProps> = ({
  seasonStart,
  today = todayIso(),
  initialStart = '',
  initialEnd = '',
  fixedEnd,
  onApply,
}) => {
  const id = useId()
  const [start, setStart] = useState(initialStart)
  const [end, setEnd] = useState(initialEnd)

  const effectiveEnd = fixedEnd ?? end
  const error = fixedEnd
    ? validateDateRange(start, fixedEnd, seasonStart, fixedEnd)
    : validateDateRange(start, end, seasonStart, today)
  const applyDisabled = !start || !effectiveEnd || !!error

  const handleApply = () => {
    if (applyDisabled) return
    onApply({ start, end: effectiveEnd })
  }

  const handleClear = () => {
    setStart('')
    if (!fixedEnd) setEnd('')
  }

  return (
    <Card look="outlined" className="mt-2 shadow-sm w-full min-w-[260px] sm:w-auto sm:inline-block p-3">
      <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
        <div className="flex flex-col gap-1 w-full sm:w-auto">
          <label htmlFor={`${id}-start`} className="text-xs text-ink-4 font-medium">{fixedEnd ? 'Window starts' : 'Start'}</label>
          <TextInput
            type="date"
            id={`${id}-start`}
            aria-label="Start date"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            value={start}
            min={seasonStart ?? undefined}
            max={fixedEnd ?? (end || today)}
            onChange={(e) => setStart(e.target.value)}
            className={`w-full sm:w-auto px-3 py-1.5 rounded-md text-sm bg-field text-ink-2 border focus:outline-none focus:ring-2 focus:ring-focus ${
              error ? 'border-danger-solid' : 'border-line-strong'
            }`}
          />
        </div>
        <div className="flex flex-col gap-1 w-full sm:w-auto">
          <label htmlFor={`${id}-end`} className="text-xs text-ink-4 font-medium">End</label>
          <TextInput
            type="date"
            id={`${id}-end`}
            aria-label="End date"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            value={effectiveEnd}
            min={start || (seasonStart ?? undefined)}
            max={today}
            disabled={!!fixedEnd}
            onChange={(e) => !fixedEnd && setEnd(e.target.value)}
            className={`w-full sm:w-auto px-3 py-1.5 rounded-md text-sm bg-field text-ink-2 border focus:outline-none focus:ring-2 focus:ring-focus disabled:opacity-60 disabled:cursor-not-allowed ${
              error ? 'border-danger-solid' : 'border-line-strong'
            }`}
          />
        </div>
        <div className="flex gap-2">
          <Button
            variant="primary"
            onClick={handleApply}
            disabled={applyDisabled}
            className="px-4 flex-1 sm:flex-none font-semibold"
          >
            Apply
          </Button>
          <Button onClick={handleClear} className="text-ink-4 flex-1 sm:flex-none hover:text-ink">
            Clear
          </Button>
        </div>
      </div>
      <p className="mt-2 text-2xs text-muted">
        {fixedEnd
          ? `window ends ${fixedEnd} (latest game day)${seasonStart ? ` · min ${seasonStart}` : ''} · start required`
          : `min = season start${seasonStart ? ` (${seasonStart})` : ''} · max = today · both required`}
      </p>
      {error && <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-danger"><span aria-hidden="true">⚠</span> {error}</p>}
    </Card>
  )
}

export default DateRangePicker

interface CoverageNoticeProps {
  requestedStart?: string
  requestedEnd?: string
  actualStart?: string | null
  actualEnd?: string | null
}

export function CoverageNotice({ requestedStart, requestedEnd, actualStart, actualEnd }: CoverageNoticeProps) {
  if (!actualStart || !actualEnd) return null
  const startClamped = actualStart !== requestedStart
  const endClamped = actualEnd !== requestedEnd
  if (!startClamped && !endClamped) return null

  let detail: string
  if (startClamped && endClamped) {
    detail = `we only have box scores from ${formatShort(actualStart)} through ${formatShort(actualEnd)}`
  } else if (startClamped) {
    detail = `we only have box scores from ${formatShort(actualStart)} onward`
  } else {
    detail = `we only have box scores through ${formatShort(actualEnd)}`
  }

  return (
    <Notice className="mb-3">
      Showing {formatShort(actualStart)} – {formatShort(actualEnd)} — {detail}.
    </Notice>
  )
}
