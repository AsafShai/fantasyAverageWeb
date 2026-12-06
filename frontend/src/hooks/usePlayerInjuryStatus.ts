import { useMemo } from 'react'
import { useGetInjuryRecordsQuery } from '../store/api/fantasyApi'
import {
  buildInjuryStatusByPlayerName,
  injuryStatusForPlayer,
  isInjuryReportUnhealthyStatus,
} from '../utils/playerInjury'

/** Out / Doubtful / Questionable / Probable from the injury report, or null. */
export function usePlayerInjuryStatus(playerName: string | null | undefined): string | null {
  const { data } = useGetInjuryRecordsQuery()
  return useMemo(() => {
    if (!playerName || !data) return null
    const status = injuryStatusForPlayer({ player_name: playerName }, buildInjuryStatusByPlayerName(data))
    return status && isInjuryReportUnhealthyStatus(status) ? status : null
  }, [data, playerName])
}
