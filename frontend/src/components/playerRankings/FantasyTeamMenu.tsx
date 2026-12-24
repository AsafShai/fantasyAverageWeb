import { fantasyTeamOptionLabel, leadWithMyTeam } from '../../myTeam/display'
import type { Team } from '../../types/api'
import {
  fantasyFilterLabel,
  fantasyTeamChipSelected,
  fantasyTeamPresetSelected,
  setFantasyTeamPreset,
  toggleFantasyTeamSelection,
  type FantasyTeamFilter,
} from '../../mobile/pages/playerRankings/filters'
import { SearchMenu } from '../../ui'

interface Props {
  value: FantasyTeamFilter
  onChange: (next: FantasyTeamFilter) => void
  teams: Team[]
  myTeamId: number | null
  isMyTeam: (teamId: number) => boolean
}

type Preset = null | 'rostered' | 0

type Option =
  | { key: string; kind: 'preset'; preset: Preset; label: string }
  | { key: string; kind: 'team'; teamId: number; label: string }

const PRESETS: { preset: Preset; label: string }[] = [
  { preset: null, label: 'All' },
  { preset: 'rostered', label: 'Rostered' },
  { preset: 0, label: 'Free Agents / Waivers' },
]

function options(teams: Team[], myTeamId: number | null, isMyTeam: (teamId: number) => boolean, query: string): Option[] {
  const all: Option[] = [
    ...PRESETS.map((preset) => ({ key: `preset-${String(preset.preset)}`, kind: 'preset' as const, preset: preset.preset, label: preset.label })),
    ...leadWithMyTeam(teams, myTeamId).map((team) => ({
      key: `team-${team.team_id}`,
      kind: 'team' as const,
      teamId: team.team_id,
      label: fantasyTeamOptionLabel(team.team_name, isMyTeam(team.team_id)),
    })),
  ]
  const q = query.trim().toLowerCase()
  if (!q) return all
  return all.filter((option) => option.label.toLowerCase().includes(q))
}

function isSelected(option: Option, value: FantasyTeamFilter): boolean {
  if (option.kind === 'preset') return fantasyTeamPresetSelected(value, option.preset)
  return fantasyTeamChipSelected(value, option.teamId)
}

/** Desktop fantasy-team menu: the same choices as the chips, behind a search. */
export function FantasyTeamMenu({ value, onChange, teams, myTeamId, isMyTeam }: Props) {
  return (
    <SearchMenu
      name="Fantasy teams"
      summary={fantasyFilterLabel(value, teams)}
      onClear={value !== null ? () => onChange(null) : undefined}
      placeholder="Rostered, waivers, team…"
      options={query => options(teams, myTeamId, isMyTeam, query).map(option => ({ ...option, selected: isSelected(option, value) }))}
      onPick={option => onChange(
        option.kind === 'preset' ? setFantasyTeamPreset(value, option.preset) : toggleFantasyTeamSelection(value, option.teamId),
      )}
      multiple
      empty="No teams match"
    />
  )
}
