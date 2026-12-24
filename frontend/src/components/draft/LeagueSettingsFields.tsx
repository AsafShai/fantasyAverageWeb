import {
  LEAGUE_ROUNDS_MAX,
  LEAGUE_ROUNDS_MIN,
  LEAGUE_SIZE_MAX,
  LEAGUE_SIZE_MIN,
  type LeagueBoardSettings,
} from '../../utils/adp'
import { Button, Toggle } from '../../ui'

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <div className="text-sm font-medium text-ink-2">{label}</div>
        <div className="text-xs text-faint">
          {min}–{max}
        </div>
      </div>
      <div className="inline-flex items-center gap-2">
        <Button size="bare"
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
          aria-label={`Decrease ${label}`}
          className="h-9 w-9 text-lg leading-none text-inherit"
        >
          −
        </Button>
        <span className="w-8 text-center text-base font-semibold tabular-nums">{value}</span>
        <Button size="bare"
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
          aria-label={`Increase ${label}`}
          className="h-9 w-9 text-lg leading-none text-inherit"
        >
          +
        </Button>
      </div>
    </div>
  )
}

export default function LeagueSettingsFields({
  value,
  onChange,
}: {
  value: LeagueBoardSettings
  onChange: (next: LeagueBoardSettings) => void
}) {
  return (
    <div className="space-y-5">
      <Stepper
        label="League size"
        value={value.teams}
        min={LEAGUE_SIZE_MIN}
        max={LEAGUE_SIZE_MAX}
        onChange={(teams) => onChange({ ...value, teams })}
      />
      <Stepper
        label="Rounds"
        value={value.rounds}
        min={LEAGUE_ROUNDS_MIN}
        max={LEAGUE_ROUNDS_MAX}
        onChange={(rounds) => onChange({ ...value, rounds })}
      />
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-sm font-medium text-ink-2">Include 3RR</div>
          <div className="text-xs text-faint">Rounds 2 and 3 both go last to first</div>
        </div>
        <div className="inline-flex rounded-md border border-line-strong overflow-hidden">
          <Toggle on={value.threeRr}
            onClick={() => onChange({ ...value, threeRr: true })}
            className="px-3 py-1.5 text-xs font-semibold"
          >
            Yes
          </Toggle>
          <Toggle on={!value.threeRr}
            onClick={() => onChange({ ...value, threeRr: false })}
            className="px-3 py-1.5 text-xs font-semibold"
          >
            No
          </Toggle>
        </div>
      </div>
    </div>
  )
}

export { Stepper }
