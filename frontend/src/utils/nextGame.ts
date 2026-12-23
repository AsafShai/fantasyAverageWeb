import { localClock } from '../components/boxScores/tipTime'
import type { NextGame } from '../types/api'
import { formatSlateDate, nbaSlateToday } from './slateWindow'

export function isTonight(game: NextGame, slateToday: string = nbaSlateToday()): boolean {
  return game.date === slateToday
}

export function opponentLabel(game: Pick<NextGame, 'is_home' | 'opponent_abbreviation'>): string {
  return `${game.is_home ? 'vs' : '@'} ${game.opponent_abbreviation}`
}

/** "Tonight @ LAC" or "Fri, Dec 25 vs LAL", plus the tip time (the viewer's
 *  clock) for tonight's game. Other days carry no time: late games fall on the
 *  next day outside the US, so a clock next to the NBA date would mislead. */
export function nextGameText(game: NextGame, slateToday?: string): { when: string; time: string | null } {
  const tonight = isTonight(game, slateToday)
  const day = tonight ? 'Tonight' : formatSlateDate(game.date, { weekday: 'short', month: 'short', day: 'numeric' })
  return {
    when: `${day} ${opponentLabel(game)}`,
    time: tonight && game.start_time ? localClock(game.start_time) : null,
  }
}
