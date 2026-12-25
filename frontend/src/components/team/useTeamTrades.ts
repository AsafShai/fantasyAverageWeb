import { useMemo } from 'react'
import { useLeagueActivity } from '../../hooks/useLeagueActivity'
import { teamCompletedTrades, teamHasTrades, teamPendingTrades } from './teamTradeList'

/** Completed and pending trades for one fantasy team. Shared by the desktop card and the phone tab. */
export function useTeamTrades(teamId: number) {
  const query = useLeagueActivity()
  const pending = useMemo(
    () => teamPendingTrades(query.data?.pending_trades, teamId),
    [query.data?.pending_trades, teamId],
  )
  const completed = useMemo(
    () => teamCompletedTrades(query.data?.trades, teamId),
    [query.data?.trades, teamId],
  )
  return {
    ...query,
    pending,
    completed,
    hasTrades: teamHasTrades(query.data?.trades, query.data?.pending_trades, teamId),
  }
}
