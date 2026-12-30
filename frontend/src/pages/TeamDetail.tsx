import { Link } from 'react-router'
import ErrorMessage from '../components/ErrorMessage'
import { TeamSkeleton } from '../components/PageSkeleton'
import { TeamDesk } from '../components/team/TeamDesk'
import { usePageTitle } from '../hooks/usePageTitle'
import { useTeamDetailPage } from '../hooks/useTeamDetailPage'
import { useMobileRedesign } from '../mobile/flag'
import { PhoneTeamSkeleton } from '../mobile/PhoneSkeletons'
import MobileTeamDetail from '../mobile/team/MobileTeamDetail'
import { getErrorMessage } from '../utils/errorMessage'
import '../mobile/team/team.css'

const TeamDetail = () => {
  const phone = useMobileRedesign()
  const t = useTeamDetailPage(phone)
  usePageTitle(t.team?.team.team_name ?? 'Team')
  if (t.isLoading) return phone ? <PhoneTeamSkeleton /> : <TeamSkeleton />
  if (t.error || !t.team) {
    return (
      <div className="flex flex-col items-start gap-4 p-4">
        <Link to="/teams" className="mr-link">‹ Back to Teams</Link>
        <ErrorMessage message={getErrorMessage(t.error, 'Failed to load team details')} />
      </div>
    )
  }
  return phone ? <MobileTeamDetail t={t} team={t.team} /> : <TeamDesk t={t} team={t.team} />
}

export default TeamDetail
