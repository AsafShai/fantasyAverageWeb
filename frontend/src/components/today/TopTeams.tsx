import type { RankingStats } from '../../types/api'
import { MyTeamMark } from '../MyTeamMark'
import { myTeamRowClass } from '../../myTeam/display'
import { useMyTeam } from '../../context/MyTeamContext'
import { Card, Heading } from '../../ui'

interface TopTeamsProps {
  teams: RankingStats[]
  /** While tonight is live: "pts · change tonight". Absent, no subtitle and no deltas (as before). */
  meta?: string | null
  /** Roto points change tonight per team id. */
  deltas?: Map<number, number>
}

const fmt = (n: number) => (Number.isInteger(n) ? String(Math.abs(n)) : Math.abs(n).toFixed(1))

export default function TopTeams({ teams, meta, deltas }: TopTeamsProps) {
  const { isMyTeam } = useMyTeam()
  return (
    <Card look="soft" className="p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
        <Heading size="base" className="sm:text-lg">Top 5 Teams (average)</Heading>
        {meta && <span className="text-2xs text-faint">{meta}</span>}
      </div>
      <div className="space-y-2">
        {teams.map((team: RankingStats, index: number) => (
          <div
            key={team.team.team_id}
            className={`flex items-center justify-between rounded-lg bg-sunken p-2.5 ${myTeamRowClass(isMyTeam(team.team.team_id))}`}
          >
            <div className="flex items-center space-x-3">
              <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-chip-blue text-xs font-medium text-on-chip-blue">
                {index + 1}
              </span>
              <span className="text-xs font-medium text-ink sm:text-sm">
                {team.team.team_name}
                <MyTeamMark teamId={team.team.team_id} />
              </span>
            </div>
            <div className="text-right">
              {meta && !!deltas?.get(team.team.team_id) && (
                <span className={`mr-2 text-xs font-bold ${deltas.get(team.team.team_id)! > 0 ? 'text-good' : 'text-bad'}`}>
                  {deltas.get(team.team.team_id)! > 0 ? '▲' : '▼'}{fmt(deltas.get(team.team.team_id)!)}
                </span>
              )}
              <span className="text-sm font-bold tabular-nums text-ink sm:text-base">
                {team.total_points}
              </span>
              <span className="ml-1 text-xs text-muted">pts</span>
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}
