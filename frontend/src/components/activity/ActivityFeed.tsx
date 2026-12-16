import { useMemo, useState } from 'react'
import type { LeagueActivity } from '../../types/activity'
import { useMyTeam } from '../../context/MyTeamContext'
import { fantasyTeamOptionLabel } from '../../myTeam/display'
import { MOVE_FILTERS, filterMoves, moveMatchesKind, type MoveFilter } from '../../utils/leagueActivity'
import ActivityFeedSummary from './ActivityFeedSummary'
import TransactionTimeline from './TransactionTimeline'
import { teamLookup } from './teams'

const PAGE = 100

const ActivityFeed = ({ activity }: { activity: LeagueActivity }) => {
  const { isMyTeam } = useMyTeam()
  const teams = useMemo(() => teamLookup(activity.teams), [activity.teams])
  const [teamId, setTeamId] = useState<number | null>(null)
  const [kind, setKind] = useState<MoveFilter>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [shown, setShown] = useState(PAGE)

  const moves = useMemo(
    () => filterMoves(activity.moves, { teamId, kind: 'all', from, to }),
    [activity.moves, teamId, from, to],
  )
  const visible = useMemo(() => moves.filter(m => moveMatchesKind(m.kind, kind)), [moves, kind])

  const resetPaging = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setShown(PAGE)
  }

  return (
    <div className="space-y-4">
      <div className="la-surface la-feed-filters" role="group" aria-label="Activity filters">
        <label>
          Team
          <select
            id="activity-team"
            value={teamId ?? ''}
            onChange={e => resetPaging(setTeamId)(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">All teams</option>
            {activity.teams.map(t => (
              <option key={t.team_id} value={t.team_id}>
                {fantasyTeamOptionLabel(t.name, isMyTeam(t.team_id))}
              </option>
            ))}
          </select>
        </label>
        <label>
          Type
          <select id="activity-kind" value={kind} onChange={e => resetPaging(setKind)(e.target.value as MoveFilter)}>
            {MOVE_FILTERS.map(f => (
              <option key={f.value} value={f.value}>{f.label}</option>
            ))}
          </select>
        </label>
        <label>
          From
          <input id="activity-from" type="date" value={from} max={to || undefined} onChange={e => resetPaging(setFrom)(e.target.value)} />
        </label>
        <label>
          To
          <input id="activity-to" type="date" value={to} min={from || undefined} onChange={e => resetPaging(setTo)(e.target.value)} />
        </label>
      </div>

      <ActivityFeedSummary moves={moves} visibleCount={visible.length} />

      <TransactionTimeline
        moves={visible.slice(0, shown)}
        teams={teams}
        emptyText={activity.moves.length === 0 ? 'No moves yet this season.' : 'No moves match these filters.'}
      />

      {visible.length > shown && (
        <button
          type="button"
          onClick={() => setShown(s => s + PAGE)}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
        >
          Show more ({visible.length - shown} left)
        </button>
      )}
    </div>
  )
}

export default ActivityFeed
