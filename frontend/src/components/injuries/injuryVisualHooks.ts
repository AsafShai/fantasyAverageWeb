import { useMemo } from 'react'
import { useGetAllPlayersQuery, useGetNbaTeamsListQuery } from '../../store/api/fantasyApi'
import { normalizePlayerName } from '../../utils/playerName'
import { nbaAbbr } from '../../utils/withWithout'
import { injuryTeamKey } from './injuryFormat'

/** Maps injury feed team labels to NBA abbreviations for {@link NbaTeamLogo}. */
export function useInjuryTeamAbbr() {
  const { data: nbaTeams } = useGetNbaTeamsListQuery()
  return useMemo(() => {
    const byKey = new Map<string, string>()
    for (const team of nbaTeams ?? []) {
      byKey.set(injuryTeamKey(team.team_name), team.abbreviation)
      byKey.set(injuryTeamKey(team.abbreviation), team.abbreviation)
    }
    return (teamLabel: string): string | null => {
      return (
        byKey.get(injuryTeamKey(teamLabel))
        ?? (/^[A-Za-z]{2,4}$/.test(teamLabel.trim()) ? teamLabel.trim().toUpperCase() : null)
      )
    }
  }, [nbaTeams])
}

export type InjuryPlayerIdLookup = (name: string, team: string) => number | undefined

/** Match report names to the shared ESPN player list; don't guess between namesakes. */
export function useInjuryPlayerId(skip: boolean): InjuryPlayerIdLookup {
  const { data } = useGetAllPlayersQuery({ limit: 1200 }, { skip })
  const teamAbbr = useInjuryTeamAbbr()
  const playersByName = useMemo(() => {
    const players = new Map<string, { id: number; team: string }[]>()
    for (const { player_id, player_name, pro_team } of data?.players ?? []) {
      if (player_id == null || player_id <= 0) continue
      const key = normalizePlayerName(player_name)
      const player = { id: player_id, team: pro_team }
      const matches = players.get(key)
      if (matches) matches.push(player)
      else players.set(key, [player])
    }
    return players
  }, [data?.players])

  return useMemo(() => (name: string, team: string) => {
    const matches = playersByName.get(normalizePlayerName(name))
    if (!matches) return undefined
    if (matches.length === 1) return matches[0].id
    const teamCode = teamAbbr(team)
    if (!teamCode) return undefined
    const code = (abbr: string) => nbaAbbr(abbr === 'PHL' ? 'PHI' : abbr)
    const sameTeam = matches.filter(player => player.team && code(player.team) === code(teamCode))
    return sameTeam.length === 1 ? sameTeam[0].id : undefined
  }, [playersByName, teamAbbr])
}