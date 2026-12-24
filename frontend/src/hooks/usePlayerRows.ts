import { useMemo, useState } from 'react'
import type { Player, ScheduleResponse } from '../types/api'
import { sortPlayers } from '../utils/playerList'
import { easternToday, opponentsByTeamDate, weekScheduleDays } from '../utils/slateWindow'

export interface PlayerSort {
  key: string
  dir: 'asc' | 'desc'
}

/** Rows of the Players table on desktop and phone: the order, the days of the schedule view and the opened matchups. */
export function usePlayerRows({ players, schedule, scheduleHorizon, showAverages, teamMap }: {
  players: Player[]
  schedule: ScheduleResponse | undefined
  scheduleHorizon: number
  showAverages: boolean
  teamMap: ReadonlyMap<number, string>
}) {
  const [sort, setSort] = useState<PlayerSort | null>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const weekDays = useMemo(() => weekScheduleDays(easternToday(), scheduleHorizon), [scheduleHorizon])
  const opponents = useMemo(() => (schedule ? opponentsByTeamDate(schedule) : new Map<string, string>()), [schedule])
  const rows = useMemo(
    () => (sort ? sortPlayers(players, sort.key, sort.dir, { showAverages, teamMap, opponents, weekDays }) : players),
    [players, sort, showAverages, teamMap, opponents, weekDays],
  )
  const toggleExpanded = (name: string) => setExpanded(prev => {
    const next = new Set(prev)
    if (!next.delete(name)) next.add(name)
    return next
  })
  return { rows, sort, setSort, expanded, toggleExpanded, weekDays, opponents }
}
