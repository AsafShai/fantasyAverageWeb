import { Link } from 'react-router'
import { useMyTeam } from '../context/MyTeamContext'
import { Select } from '../ui'

export function MyTeamSelect({
  fullWidth = false,
  onNavigate,
}: {
  fullWidth?: boolean
  onNavigate?: () => void
}) {
  const { teams, myTeam, myTeamId, expectedTeamId, setMyTeamId } = useMyTeam()
  // The header keeps its layout while the team names are on their way.
  const expected = fullWidth ? null : expectedTeamId
  const linkId = myTeam?.team_id ?? expected
  // Short of room the link stays; Settings has the choice too.
  const tight = !fullWidth && linkId != null ? 'max-[955px]:hidden' : ''

  return (
    <div className={`flex min-w-0 items-center ${fullWidth ? 'w-full gap-1.5 px-2 py-2' : 'shrink-0 gap-2'}`}>
      {linkId != null && (
        <Link
          to={`/team/${linkId}`}
          onClick={onNavigate}
          title={myTeam?.team_name}
          className={`text-xs font-semibold text-link-strong hover:underline ${
            fullWidth ? 'min-w-0 flex-1 truncate' : 'whitespace-nowrap'
          }`}
        >
          {fullWidth ? myTeam?.team_name : <><span className="max-[955px]:hidden">Go to my team</span><span className="min-[955px]:hidden">My team</span> ›</>}
        </Link>
      )}
      <Select
        aria-label="My team"
        value={myTeamId ?? ''}
        onChange={(event) => {
          const value = event.target.value
          setMyTeamId(value === '' ? null : Number(value))
        }}
        className={`px-1.5 py-1 text-xs text-ink-3 truncate ${fullWidth ? 'min-w-0 flex-1' : `max-w-[9rem] ${expected != null ? 'w-36' : linkId == null ? 'max-[820px]:w-[6.5rem] max-[820px]:text-2xs' : ''} ${tight}`}`}
      >
        <option value="">{myTeam ? 'Clear' : 'Select my team'}</option>
        {teams.map(team => (
          <option key={team.team_id} value={team.team_id}>
            {team.team_name}
          </option>
        ))}
      </Select>
    </div>
  )
}
