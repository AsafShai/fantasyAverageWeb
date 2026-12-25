import { Link } from 'react-router'
import { useGetTeamsListQuery } from '../store/api/fantasyApi'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import { MyTeamMark } from '../components/MyTeamMark'
import { leadWithMyTeam, myTeamRowClass } from '../myTeam/display'
import { useMyTeam } from '../context/MyTeamContext'
import { useMobileRedesign } from '../mobile/flag'
import MobileTeams from '../mobile/team/MobileTeams'
import { Heading } from '../ui'

const Teams = () => {
  const { data: teams, error, isLoading } = useGetTeamsListQuery()
  const { myTeamId, isMyTeam } = useMyTeam()
  const mobileRedesign = useMobileRedesign()

  if (isLoading) return <LoadingSpinner />
  if (error) return <ErrorMessage message={getErrorMessage(error, 'Failed to load teams')} />
  if (!teams || teams.length === 0) return <ErrorMessage message="No teams found" />
  if (mobileRedesign) return <MobileTeams teams={teams} />

  return (
    <div className="max-w-7xl mx-auto px-4">
      <div className="mb-8">
        <Heading as="h1" size="hero" brand className="mb-2">
          Teams
        </Heading>
        <p className="text-ink-4">Browse all teams in your fantasy league</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {leadWithMyTeam(teams, myTeamId).map((team) => (
          <Link
            key={team.team_id}
            to={`/team/${team.team_id}`}
            className={`block bg-surface rounded-lg shadow hover:shadow-lg transition-shadow duration-200 p-6 ${myTeamRowClass(isMyTeam(team.team_id))}`}
          >
            <div className="flex items-center justify-between">
              <div>
                <Heading size="card" className="font-semibold mb-1">
                  {team.team_name}
                  <MyTeamMark teamId={team.team_id} />
                </Heading>
                <p className="text-sm text-muted">Team #{team.team_id}</p>
              </div>
              <svg aria-hidden="true"
                className="w-6 h-6 text-faint"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 5l7 7-7 7"
                />
              </svg>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}

export default Teams
