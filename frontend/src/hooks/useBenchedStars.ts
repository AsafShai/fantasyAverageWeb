import { useMemo } from 'react'
import { useGetLineupSlotsQuery, useGetNextGamesQuery } from '../store/api/fantasyApi'
import { benchedTonight, type BenchedStar } from '../utils/benchedStars'
import { nbaSlateToday } from '../utils/slateWindow'
import { useInjuryBadges } from './useInjuryBadges'
import { usePlayerRanks } from './usePlayerRanks'

const POLL = { pollingInterval: 5 * 60 * 1000, refetchOnFocus: true }

/** Everyone left on a fantasy bench tonight, league-wide. `null` until loaded. */
export function useBenchedStars(): { benched: BenchedStar[] | null; isError: boolean } {
  const lineups = useGetLineupSlotsQuery(undefined, POLL)
  const nextGames = useGetNextGamesQuery(undefined, POLL)
  const injuries = useInjuryBadges()
  const season = usePlayerRanks('season')
  const month = usePlayerRanks('last_30')
  const slateToday = nbaSlateToday()

  const slots = lineups.data?.slots
  const games = nextGames.data?.teams
  const ranksReady = season.isReady && month.isReady
  const benched = useMemo(() => slots && games && ranksReady
    ? benchedTonight({
        players: season.players, slots, nextGames: games, injuries,
        seasonRanks: season.ranks, monthRanks: month.ranks, slateToday,
      })
    : null, [slots, games, ranksReady, season.players, season.ranks, month.ranks, injuries, slateToday])

  return { benched, isError: !benched && (lineups.isError || nextGames.isError || season.isError || month.isError) }
}
