import { useMemo, useState } from 'react'
import type { LeagueActivity } from '../../types/activity'
import { useMyTeam } from '../../context/MyTeamContext'
import { fantasyTeamOptionLabel } from '../../myTeam/display'
import ActivityFeedSummary from '../../components/activity/ActivityFeedSummary'
import TransactionTimeline from '../../components/activity/TransactionTimeline'
import { teamLookup } from '../../components/activity/teams'
import { MOVE_FILTERS, filterMoves, moveMatchesKind, type MoveFilter } from '../../utils/leagueActivity'
import { SelectSheet } from '../../ui'

const PAGE = 100
const DATE = 'min-h-10.5 w-full rounded-md border border-mr-border bg-mr-card px-2.5 text-sm/normal text-mr-text scheme-light'
const ALL = 'all'

/** Phone Activity tab: Team/Type sheets, From/To dates, counts, moves grouped by day. */
export default function MobileActivityFeed({ activity }: { activity: LeagueActivity }) {
  const { isMyTeam } = useMyTeam()
  const teams = useMemo(() => teamLookup(activity.teams), [activity.teams])
  const [teamId, setTeamId] = useState<number | null>(null)
  const [kind, setKind] = useState<MoveFilter>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [shown, setShown] = useState(PAGE)

  const moves = useMemo(() => filterMoves(activity.moves, { teamId, kind: 'all', from, to }), [activity.moves, teamId, from, to])
  const visible = useMemo(() => moves.filter((m) => moveMatchesKind(m.kind, kind)), [moves, kind])
  const resetPaging = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setShown(PAGE)
  }

  const teamOptions = [
    { value: ALL, label: 'All teams' },
    ...activity.teams.map((t) => ({ value: String(t.team_id), label: fantasyTeamOptionLabel(t.name, isMyTeam(t.team_id)) })),
  ]
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 [&_.mr-select]:rounded-md!" role="group" aria-label="Activity filters">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="mr-meta">Team</span>
          <SelectSheet
            id="activity-team"
            label="Team"
            options={teamOptions}
            value={teamId === null ? ALL : String(teamId)}
            onChange={(v) => resetPaging(setTeamId)(v === ALL ? null : Number(v))}
            wide
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="mr-meta">Type</span>
          <SelectSheet id="activity-kind" label="Type" options={MOVE_FILTERS} value={kind} onChange={resetPaging(setKind)} wide />
        </div>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="mr-meta">From</span>
          <input type="date" className={DATE} value={from} max={to || undefined} onChange={(e) => resetPaging(setFrom)(e.target.value)} />
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="mr-meta">To</span>
          <input type="date" className={DATE} value={to} min={from || undefined} onChange={(e) => resetPaging(setTo)(e.target.value)} />
        </label>
      </div>

      <ActivityFeedSummary moves={moves} visibleCount={visible.length} />

      <TransactionTimeline
        moves={visible.slice(0, shown)}
        teams={teams}
        emptyText={activity.moves.length === 0 ? 'No moves yet this season.' : 'No moves match these filters.'}
      />
      {visible.length > shown && (
        <button type="button" className="mr-btn" onClick={() => setShown((s) => s + PAGE)}>
          Show more ({visible.length - shown} left)
        </button>
      )}
    </>
  )
}
