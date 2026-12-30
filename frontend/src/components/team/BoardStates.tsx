import type { TeamBoard } from '../../hooks/useTeamBoard'
import type { TeamDetailPage } from '../../hooks/useTeamDetailPage'
import type { TeamDetail } from '../../types/api'
import { getErrorMessage } from '../../utils/errorMessage'
import { rosterDayNote } from '../../utils/rosterDay'
import { Loading, SkeletonRows } from '../../ui'
import { CoverageNotice } from '../DateRangePicker'
import ErrorMessage from '../ErrorMessage'
import { MovesStrip } from '../rosterDay/MovesStrip'

/** What stands in for the players table when there are no rows to draw; null when there are. */
export function BoardGap({ t, board }: { t: TeamDetailPage; board: TeamBoard }) {
  if (t.viewId === 'night' && t.rosterDayError && !t.rosterDayFetching && !t.rosterDay) {
    return <ErrorMessage message={getErrorMessage(t.rosterDayError, 'Failed to load the roster for this night')} />
  }
  if (t.gamesError && board.rows === undefined && (t.view === 'ahead' || t.view === 'schedule')) {
    return <ErrorMessage message={getErrorMessage(t.gamesError, 'Failed to load the NBA schedule')} />
  }
  if (board.rows === undefined) {
    return <Loading><SkeletonRows count={14} row="h-10" className="p-3" /></Loading>
  }
  if (board.rows === null) {
    return <p className="mr-tm-gap">Roster data is unavailable right now. The team numbers are from the last known snapshot.</p>
  }
  if (!board.rows.some(row => row.player)) {
    return <p className="mr-tm-gap">{board.canFilterPlayed && t.onlyPlayed ? 'No players logged a game this night.' : 'No roster for this night.'}</p>
  }
  return null
}

/** The dates picked for "Custom" that we have no box scores for. */
export function PeriodCoverage({ t, team }: { t: TeamDetailPage; team: TeamDetail }) {
  if (t.viewId !== 'custom' || !t.customRange || !t.periodReady) return null
  return (
    <div className="mr-tm-coverage">
      <CoverageNotice requestedStart={t.customRange.start} requestedEnd={t.customRange.end} actualStart={team.actual_start} actualEnd={team.actual_end} />
    </div>
  )
}

/** Under the players: when the lineup locks, and the adds and drops of the night. */
export function NightFoot({ t, lit, onPick }: { t: TeamDetailPage; lit: number | null; onPick: (id: number) => void }) {
  const day = t.rosterDay
  if (t.viewId !== 'night' || !day) return null
  return (
    <div className="mr-tm-foot">
      <p className="mr-meta" data-testid="roster-day-note">{rosterDayNote(day, undefined, t.noSpoilers)}</p>
      <MovesStrip day={day} highlight={lit} onPick={onPick} />
    </div>
  )
}
