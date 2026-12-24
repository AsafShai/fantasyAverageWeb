import { fantasyTeamOptionLabel, leadWithMyTeam } from '../../myTeam/display'
import { SearchMenu } from '../../ui'

interface TeamOption {
  team_id: number
  team_name: string
}

interface Props {
  value: number | null
  onChange: (next: number | null) => void
  teams: TeamOption[]
  myTeamId: number | null
  isMyTeam: (teamId: number) => boolean
}

type Option = { key: string; teamId: number | null; label: string }

function labelFor(value: number | null, teams: TeamOption[], isMyTeam: (teamId: number) => boolean): string {
  if (value === null) return 'All Teams'
  if (value === 0) return 'Free Agents / Waivers'
  const team = teams.find((item) => item.team_id === value)
  return team ? fantasyTeamOptionLabel(team.team_name, isMyTeam(team.team_id)) : 'All Teams'
}

function options(teams: TeamOption[], myTeamId: number | null, isMyTeam: (teamId: number) => boolean, query: string): Option[] {
  const all: Option[] = [
    { key: 'all', teamId: null, label: 'All Teams' },
    { key: 'free', teamId: 0, label: 'Free Agents / Waivers' },
    ...leadWithMyTeam(teams, myTeamId).map((team) => ({
      key: `team-${team.team_id}`,
      teamId: team.team_id,
      label: fantasyTeamOptionLabel(team.team_name, isMyTeam(team.team_id)),
    })),
  ]
  const q = query.trim().toLowerCase()
  if (!q) return all
  return all.filter((option) => option.label.toLowerCase().includes(q))
}

/** Desktop fantasy-team menu for Players: one team, behind a search. */
export function FantasyTeamSelect({ value, onChange, teams, myTeamId, isMyTeam }: Props) {
  return (
    <SearchMenu
      name="Fantasy teams"
      summary={labelFor(value, teams, isMyTeam)}
      onClear={value !== null ? () => onChange(null) : undefined}
      placeholder="Waivers, team…"
      options={query => options(teams, myTeamId, isMyTeam, query).map(option => ({ ...option, selected: option.teamId === value }))}
      onPick={option => onChange(option.teamId)}
      empty="No teams match"
    />
  )
}
