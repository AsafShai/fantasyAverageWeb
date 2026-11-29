import { NbaTeamLogo } from '../NbaTeamSelect'

export function InjuryTeamLogo({ abbr }: { abbr: string | null }) {
  if (!abbr) return null
  return <NbaTeamLogo abbr={abbr} size={22} />
}