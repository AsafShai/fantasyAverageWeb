import { useMemo } from 'react'
import type { CustomDateRange, Player, Team, TimePeriod } from '../../../types/api'
import { useGetTeamDetailQuery } from '../../../store/api/fantasyApi'
import type { PlayerValueLookup } from '../utils/playerValues'
import { rosterWithPending } from '../utils/pendingIncoming'
import { TeamTradeSection } from './TeamTradeSection'
import { TeamSideCard } from '../mobile/TradeSideCard'

function withoutNoData(players: Player[] | undefined): Player[] {
  return (players ?? []).filter(player => player.has_data !== false)
}

/** One extra team in a 3+ deal. Loads its own roster. */
export function ExtraTeamColumn({
  title,
  team,
  timePeriod,
  customRange,
  viewMode,
  teams,
  selectedPlayers,
  onPlayerSelect,
  onPlayerRemove,
  onTeamChange,
  onRemoveTeam,
  sendToTeams,
  pendingIncoming,
  periodRanks,
  periodLabel,
  playerValue,
  mobile,
}: {
  title: string
  team: Team
  timePeriod: TimePeriod
  customRange: CustomDateRange | null
  viewMode: 'totals' | 'averages'
  /** Current team plus every team not already in the deal. */
  teams: Team[]
  selectedPlayers: Player[]
  onPlayerSelect: (player: Player, destinationTeamId?: number) => void
  onPlayerRemove: (player: Player) => void
  onTeamChange: (team: Team) => void
  onRemoveTeam: () => void
  sendToTeams: Team[]
  pendingIncoming: Player[]
  periodRanks?: Record<string, number>
  periodLabel?: string
  playerValue?: PlayerValueLookup
  mobile: boolean
}) {
  const customParams = timePeriod === 'custom' && customRange ? { start: customRange.start, end: customRange.end } : {}
  const { data, isFetching, error } = useGetTeamDetailQuery({ teamId: team.team_id, time_period: timePeriod, ...customParams })
  const roster = useMemo(() => {
    const base = withoutNoData(data?.players)
    return rosterWithPending(base, pendingIncoming)
  }, [data?.players, pendingIncoming])
  const ranks = periodRanks ?? data?.category_ranks
  const resolved = useMemo(
    () => selectedPlayers
      .map(selected => roster.players.find(player => player.player_id != null && player.player_id === selected.player_id) ?? roster.players.find(player => player.player_name === selected.player_name))
      .filter((player): player is Player => player != null),
    [selectedPlayers, roster.players],
  )
  if (mobile) {
    return (
      <TeamSideCard
        sideId={`extra-${team.team_id}`}
        title={title}
        teams={teams}
        selectedTeam={team}
        onTeamChange={(next) => { if (next && next.team_id !== team.team_id) onTeamChange(next) }}
        players={roster.players}
        pendingKeys={roster.pendingKeys}
        selectedPlayers={resolved}
        onPlayerSelect={onPlayerSelect}
        onPlayerRemove={onPlayerRemove}
        isLoadingTeams={false}
        isLoadingPlayers={isFetching}
        teamsError={undefined}
        playersError={error}
        viewMode={viewMode}
        playerValue={playerValue}
        categoryRanks={ranks}
        periodLabel={periodLabel}
        onRemoveTeam={onRemoveTeam}
        sendToTeams={sendToTeams}
      />
    )
  }
  return (
    <TeamTradeSection
      title={title}
      teams={teams}
      selectedTeam={team}
      onTeamChange={(next) => { if (next && next.team_id !== team.team_id) onTeamChange(next) }}
      players={roster.players}
      pendingKeys={roster.pendingKeys}
      selectedPlayers={resolved}
      onPlayerSelect={onPlayerSelect}
      onPlayerRemove={onPlayerRemove}
      isLoadingTeams={false}
      isLoadingPlayers={isFetching}
      teamsError={undefined}
      playersError={error}
      viewMode={viewMode}
      playerValue={playerValue}
      categoryRanks={ranks}
      periodLabel={periodLabel}
      onRemoveTeam={onRemoveTeam}
      sendToTeams={sendToTeams}
    />
  )
}
