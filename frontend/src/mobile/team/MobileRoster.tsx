import type { MobileTeamDetailProps } from './types'
import { Segmented } from '../../ui'
import { DailyRoster } from './DailyRoster'
import { StatsRoster } from './StatsRoster'
import { ScheduleRoster } from './ScheduleRoster'

// ── Roster tab ─────────────────────────────────────────────────────────────

export default function MobileRoster(p: MobileTeamDetailProps) {
  return (
    <>
      <Segmented
        label="Roster view"
        options={[
          { value: 'daily', label: 'Daily' },
          { value: 'stats', label: 'Stats' },
          { value: 'schedule', label: 'Schedule' },
        ]}
        value={p.mode}
        onChange={p.onMode}
      />
      {p.mode === 'daily' ? <DailyRoster {...p} /> : p.mode === 'stats' ? <StatsRoster {...p} /> : <ScheduleRoster {...p} />}
    </>
  )
}
