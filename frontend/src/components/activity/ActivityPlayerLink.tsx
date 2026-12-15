import type { ActivityPlayer } from '../../types/activity'
import { PlayerHeadshot } from '../PlayerHeadshot'
import PlayerNameLink from '../PlayerNameLink'

export default function ActivityPlayerLink({
  player, size = 32, prefix,
}: {
  player: ActivityPlayer
  size?: number
  prefix?: string
}) {
  const id = player.player_id > 0 ? player.player_id : undefined
  return (
    <PlayerNameLink name={player.name} playerId={id} className="la-player">
      <PlayerHeadshot key={id} playerId={id} size={size} />
      <span className="la-player-name">{prefix && `${prefix} `}{player.name}</span>
    </PlayerNameLink>
  )
}
