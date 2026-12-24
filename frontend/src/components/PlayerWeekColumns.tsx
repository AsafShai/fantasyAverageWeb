import type { WeekScheduleDay } from '../utils/slateWindow'
import './MatchupDisplay.css'
import { Toggle } from '../ui'

export type PlayerTableMode = 'daily' | 'stats' | 'schedule'

export const SCHEDULE_HORIZONS = [7, 14, 28] as const
export type ScheduleHorizon = (typeof SCHEDULE_HORIZONS)[number]

export function ScheduleHorizonToggle({
  value,
  onChange,
  variant = 'classic',
}: {
  value: ScheduleHorizon
  onChange: (value: ScheduleHorizon) => void
  /** `segmented` matches the team-page roster. Other pages keep the classic buttons. */
  variant?: 'classic' | 'segmented'
}) {
  if (variant === 'segmented') {
    return (
      <div className="mr-seg mr-sm mr-fit" role="group" aria-label="Schedule horizon">
        {SCHEDULE_HORIZONS.map(days => (
          <button
            key={days}
            type="button"
            aria-pressed={value === days}
            className="mr-seg-btn"
            onClick={() => onChange(days)}
          >
            {days} days
          </button>
        ))}
      </div>
    )
  }
  return (
    <div className="flex w-full overflow-hidden rounded border border-line-strong sm:w-auto">
      {SCHEDULE_HORIZONS.map((days, index) => (
        <Toggle
          on={value === days}
          key={days}
          className={`flex-1 px-3 py-1.5 text-sm whitespace-nowrap sm:flex-none ${index > 0 ? 'border-l border-line-strong' : ''} ${value === days ? 'font-medium' : ''}`}
          onClick={() => onChange(days)}
        >
          {days} days
        </Toggle>
      ))}
    </div>
  )
}

const MODE_LABELS: Record<PlayerTableMode, string> = { daily: 'Daily', stats: 'Stats', schedule: 'Schedule' }

export function StatsScheduleToggle({
  mode,
  onChange,
  includeDaily = false,
  variant = 'classic',
}: {
  mode: PlayerTableMode
  onChange: (mode: PlayerTableMode) => void
  /** Adds the Daily (roster by day) mode, first. Team page only. */
  includeDaily?: boolean
  /** `segmented` matches the team-page roster. Other pages keep the classic buttons. */
  variant?: 'classic' | 'segmented'
}) {
  const modes: PlayerTableMode[] = includeDaily ? ['daily', 'stats', 'schedule'] : ['stats', 'schedule']
  if (variant === 'segmented') {
    return (
      <div className="mr-seg mr-sm mr-fit" role="group" aria-label="Roster view">
        {modes.map(value => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            className="mr-seg-btn"
            onClick={() => onChange(value)}
          >
            {MODE_LABELS[value]}
          </button>
        ))}
      </div>
    )
  }
  return (
    <div className="flex w-full self-start overflow-hidden rounded border border-line-strong sm:w-auto">
      {modes.map((value, index) => (
        <Toggle
          on={mode === value}
          key={value}
          className={`flex-1 sm:flex-none px-3 py-1.5 text-sm whitespace-nowrap ${index < modes.length - 1 ? 'border-r border-line-strong' : ''} ${mode === value ? 'font-medium' : ''}`}
          onClick={() => onChange(value)}
        >
          {MODE_LABELS[value]}
        </Toggle>
      ))}
    </div>
  )
}

export function WeekDayHeading({ day }: { day: WeekScheduleDay }) {
  return (
    <span className="flex flex-col items-center leading-tight normal-case">
      <span>{day.weekday}</span>
      <span className="font-normal">{day.label}</span>
    </span>
  )
}

export function WeekOpponent({ opponent }: { opponent: string | undefined }) {
  if (!opponent) return null
  return <span className="mq-opp">vs {opponent}</span>
}
