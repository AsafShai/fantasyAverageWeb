import { useMemo } from 'react'
import { useGetNbaTeamsListQuery } from '../../store/api/fantasyApi'
import { nbaTeamLogoUrl } from '../../utils/nbaImages'
import { injuryTeamKey } from './injuryFormat'

export function useInjuryTeamLogo() {
  const { data: nbaTeams } = useGetNbaTeamsListQuery()
  return useMemo(() => {
    const byKey = new Map<string, string>()
    for (const team of nbaTeams ?? []) {
      byKey.set(injuryTeamKey(team.team_name), team.abbreviation)
      byKey.set(injuryTeamKey(team.abbreviation), team.abbreviation)
    }
    return (teamLabel: string): string | null => {
      const abbr =
        byKey.get(injuryTeamKey(teamLabel))
        ?? (/^[A-Za-z]{2,4}$/.test(teamLabel.trim()) ? teamLabel.trim().toUpperCase() : null)
      return abbr ? nbaTeamLogoUrl(abbr, 40) : null
    }
  }, [nbaTeams])
}