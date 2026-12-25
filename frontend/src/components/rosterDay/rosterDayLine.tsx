import type { ReactNode } from 'react'
import type { RosterDayPlayer, RosterDayStats, PlayerStats } from '../../types/api'
import { isBench } from '../../utils/rosterDay'
import { Shooting } from './rosterDayCells'

/** Columns and values of one player's day. */

export const hasLine = (player: RosterDayPlayer) => (player.status === 'played' || player.status === 'live') && !!player.stats
export const TH = 'text-xs font-medium text-muted uppercase tracking-wider'

export const INFO_COLUMNS: { label: string; align: 'left' | 'right'; key: string }[] = [
  { label: 'Position', align: 'left', key: 'pos' },
  { label: 'Pro Team', align: 'left', key: 'team' },
  { label: 'Opp', align: 'left', key: 'opp' },
]

export const STAT_HEADER_COLUMNS: { label: string; align: 'right' }[] = [
  { label: 'Min', align: 'right' },
  { label: 'FG%', align: 'right' },
  { label: 'FT%', align: 'right' },
  { label: '3PM', align: 'right' },
  { label: 'REB', align: 'right' },
  { label: 'AST', align: 'right' },
  { label: 'STL', align: 'right' },
  { label: 'BLK', align: 'right' },
  { label: 'PTS', align: 'right' },
]

export const NO_GAME_TODAY = 'No game today'

export function oppLabel(isToday: boolean, player: RosterDayPlayer): string {
  if (player.opponent) return `vs ${player.opponent}`
  return isToday ? NO_GAME_TODAY : '—'
}

export function statCells(player: RosterDayPlayer): ReactNode[] {
  const s = player.stats
  if (hasLine(player) && s) {
    const muted = isBench(player.lineup_slot)
    return [
      s.minutes,
      <Shooting made={s.fgm} attempted={s.fga} muted={muted} />,
      <Shooting made={s.ftm} attempted={s.fta} muted={muted} />,
      s.three_pm, s.reb, s.ast, s.stl, s.blk, s.pts,
    ]
  }
  // Today's "No game today" is already in the Opp column.
  const first = player.status === 'dnp' ? 'DNP' : '—'
  return [first, '—', '—', '—', '—', '—', '—', '—', '—']
}

/** Map single-game line to PlayerStats shape so MatchupCell can weight Best Cat vs season benchmarks. */
export function rosterDayStatsToPlayerStats(s: RosterDayStats | null | undefined): PlayerStats | undefined {
  if (!s) return undefined
  const gp = 1
  return {
    minutes: s.minutes,
    fgm: s.fgm,
    fga: s.fga,
    ftm: s.ftm,
    fta: s.fta,
    fg_percentage: s.fga > 0 ? s.fgm / s.fga : 0,
    ft_percentage: s.fta > 0 ? s.ftm / s.fta : 0,
    three_pm: s.three_pm,
    reb: s.reb,
    ast: s.ast,
    stl: s.stl,
    blk: s.blk,
    pts: s.pts,
    gp,
  }
}
