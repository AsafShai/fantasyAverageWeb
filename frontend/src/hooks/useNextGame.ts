import { fantasyProTeam } from '../components/boxScores/proTeam'
import { useGetNextGamesQuery } from '../store/api/fantasyApi'
import type { NextGame } from '../types/api'

/** The NBA team's next game, or null when it has none left or it is not loaded. */
export function useNextGame(proTeam: string | null | undefined): NextGame | null {
  const { data } = useGetNextGamesQuery(undefined, { skip: !proTeam })
  return (proTeam && data?.teams[fantasyProTeam(proTeam)]) || null
}
