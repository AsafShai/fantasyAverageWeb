import { Tray, ChipRow, Chip } from '../../ui'
import { addDays } from '../../utils/slateWindow'
import { dayLabel } from '../../utils/rosterDay'

/** Day stepper and filter of the roster-by-day view. */

// ---------------------------------------------------------------------------
// Stepper (sits where the period selector does in Stats mode)
// ---------------------------------------------------------------------------

export function RosterDayStepper({
  date,
  firstDate,
  lastDate,
  note,
  onChange,
  compact = false,
}: {
  date: string
  firstDate?: string
  lastDate?: string
  note?: string
  onChange: (date: string) => void
  /** Denser layout for mobile sticky toolbars. */
  compact?: boolean
}) {
  const atStart = !!firstDate && date <= firstDate
  const atToday = !!lastDate && date >= lastDate
  const stepButton = compact
    ? 'rounded-md px-1.5 py-1 text-2xs font-medium text-ink-4 hover:text-ink-2 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed'
    : 'rounded-md px-2 py-1.5 text-xs font-medium text-ink-4 hover:text-ink-2 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed'
  return (
    <div
      className={
        compact
          ? 'flex w-full flex-row flex-wrap items-center gap-x-2 gap-y-1'
          : 'flex w-full flex-col gap-1.5 sm:w-auto sm:flex-row sm:items-center sm:justify-end sm:gap-2'
      }
    >
      {note && (
        <span
          className={compact ? 'w-full truncate text-3xs leading-tight text-muted' : 'text-xs text-muted'}
          data-testid="roster-day-note"
        >
          {note}
        </span>
      )}
      <Tray className={`flex w-full flex-1 items-center gap-0.5 p-0.5 sm:w-auto ${compact ? 'min-w-0' : ''}`}>
        <button type="button" aria-label="Previous day" className={stepButton} disabled={atStart} onClick={() => onChange(addDays(date, -1))}>
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <label className={`relative flex-1 cursor-pointer rounded-md bg-surface text-center font-medium whitespace-nowrap text-link shadow-sm sm:flex-none ${compact ? 'min-w-0 px-2 py-1 text-2xs sm:min-w-[5.5rem]' : 'px-3 py-1.5 text-xs sm:min-w-[6.5rem]'}`}>
          {dayLabel(date)}
          <input
            type="date"
            aria-label="Pick a day"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            value={date}
            min={firstDate}
            max={lastDate}
            onChange={(e) => e.target.value && onChange(e.target.value)}
          />
        </label>
        <button type="button" aria-label="Next day" className={stepButton} disabled={atToday} onClick={() => onChange(addDays(date, 1))}>
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
        </button>
        <button
          type="button"
          className={
            compact
              ? 'rounded-md px-2 py-1 text-center text-2xs font-medium whitespace-nowrap text-ink-4 transition-all duration-200 hover:text-ink-2 disabled:cursor-not-allowed disabled:opacity-40'
              : 'rounded-md px-3 py-1.5 text-center text-xs font-medium whitespace-nowrap text-ink-4 transition-all duration-200 hover:text-ink-2 disabled:cursor-not-allowed disabled:opacity-40'
          }
          disabled={atToday}
          onClick={() => lastDate && onChange(lastDate)}
        >
          Today
        </button>
      </Tray>
    </div>
  )
}

function rosterFilterBtnClass(active: boolean) {
  return [
    'flex-1 whitespace-nowrap text-center font-medium transition-all duration-200 sm:flex-none sm:min-w-[5.5rem] px-3 py-1.5 text-xs',
    active
      ? 'bg-accent text-white'
      : 'bg-surface text-ink-3 hover:bg-sunken',
  ].join(' ')
}

/** Past days, and today once games are counted live — All vs Played only (same pill pattern as Per Game / Totals). */
export function RosterDayOnlyPlayedToggle({
  checked,
  onChange,
  compact = false,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  compact?: boolean
}) {
  if (compact) {
    return (
      <ChipRow label="Roster rows" wrap className="mr-tm-roster-filter">
        <Chip selected={!checked} onClick={() => onChange(false)}>
          All players
        </Chip>
        <Chip selected={checked} onClick={() => onChange(true)}>
          Played only
        </Chip>
      </ChipRow>
    )
  }

  return (
    <div
      role="group"
      aria-label="Roster rows"
      data-testid="roster-day-only-played"
      className="flex w-full min-w-0 overflow-hidden rounded border border-line-strong sm:w-auto"
    >
      <button
        type="button"
        aria-pressed={!checked}
        className={`${rosterFilterBtnClass(!checked)} border-r border-line-strong`}
        onClick={() => onChange(false)}
      >
        All players
      </button>
      <button
        type="button"
        aria-pressed={checked}
        className={rosterFilterBtnClass(checked)}
        onClick={() => onChange(true)}
      >
        Played only
      </button>
    </div>
  )
}
