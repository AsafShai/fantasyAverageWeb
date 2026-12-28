import type { PlayerGameLogGame } from '../types/api'
import { countValue, whole } from '../utils/playerGameLog'
import { fouledOut } from './boxScores/lineupGroups'
import { StatCell } from './boxScores/panel/playerMarks'

/** Personal fouls in one game of the log, red when he fouled out, as in the box score. */
export function GameLogFouls({ game }: { game: PlayerGameLogGame }) {
  const fouls = countValue(game, 'pf')
  const text = fouls == null ? '' : whole(fouls)
  return <StatCell value={text} hide={false} alert={fouledOut(text)} />
}
