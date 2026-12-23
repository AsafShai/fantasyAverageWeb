import { NbaTeamLogo } from '../NbaTeamSelect'
import { PlayerHeadshot } from '../PlayerHeadshot'

export function InjuryTeamLogo({ abbr }: { abbr: string | null }) {
  if (!abbr) return null
  return <NbaTeamLogo abbr={abbr} size={22} />
}

export function InjuryPlayerPhoto({ name, playerId, size = 32 }: {
  name: string
  playerId?: number
  size?: number
}) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join('')
  return <PlayerHeadshot key={playerId} playerId={playerId} fallback={initials} size={size} />
}