import { useState } from 'react'
import type { BoardRow, TeamBoard } from '../../hooks/useTeamBoard'
import type { TeamDetailPage } from '../../hooks/useTeamDetailPage'
import type { PlayerMatchup, TeamDetail } from '../../types/api'
import { formatShort } from '../../utils/dateRange'
import { formatSlateDate } from '../../utils/slateWindow'
import type { ZDetail } from './ZPanel'

const PERIOD_NAME = { season: 'Season', last_7: 'Last 7 days', last_15: 'Last 15 days', last_30: 'Last 30 days' } as const

/** What the open window over the players table shows, on the desktop and the phone. */
export function useBoardWindows(t: TeamDetailPage, team: TeamDetail, board: TeamBoard) {
  const [zRow, setZRow] = useState<{ view: string; key: string } | null>(null)
  const [matchup, setMatchup] = useState<PlayerMatchup | null>(null)
  const [lit, setLit] = useState<{ night: string; id: number } | null>(null)

  const at = `${t.viewId}|${t.night}`
  const span = t.viewId === 'custom' && t.customRange
    ? `${formatShort(t.customRange.start)} – ${formatShort(t.customRange.end)}`
    : PERIOD_NAME[t.viewId as keyof typeof PERIOD_NAME]
  const about = t.view === 'period'
    ? `${span}, ${t.showAverages ? 'per game' : 'totals'}, against the league average`
    : `${formatSlateDate(t.night, { weekday: 'short', month: 'short', day: 'numeric' })}, against the league average`

  /** Read from the table each time, so an open window follows live numbers. */
  const detail = (): ZDetail | null => {
    if (!zRow || zRow.view !== at) return null
    if (zRow.key === 'team') {
      const explanation = board.head.explain?.()
      if (!explanation || board.head.z == null) return null
      return { key: 'team', name: `${team.team.team_name} starters`, playerId: null, z: board.head.z, explanation, live: board.head.live, about }
    }
    const row = board.rows?.find(r => r.key === zRow.key)
    const explanation = row?.explain?.()
    if (!row?.player || !explanation || row.z == null) return null
    return { key: row.key, name: row.player.name, playerId: row.player.id, z: row.z, explanation, live: row.live, about: row.live ? 'So far tonight, against the league average' : about }
  }

  return {
    z: detail(),
    openZ: (row: BoardRow | 'team') => setZRow({ view: at, key: row === 'team' ? 'team' : row.key }),
    closeZ: () => setZRow(null),
    matchup,
    openMatchup: setMatchup,
    closeMatchup: () => setMatchup(null),
    /** The player picked in the moves line. */
    lit: lit?.night === t.night ? lit.id : null,
    toggleLit: (id: number) => setLit(now => (now?.id === id && now.night === t.night ? null : { night: t.night, id })),
  }
}
