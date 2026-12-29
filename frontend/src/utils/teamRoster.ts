import type { Player, PlayerStatKey } from '../types/api'
import { weekGameCount, type WeekScheduleDay } from './slateWindow'
import { lineupSlotOrder } from './rosterDay'
import { playerUsgPct } from './teamRosterStatMeta'
import type { TeamRosterStatMeta } from './teamRosterStatMeta'
import { aggregatePlayerAverages } from './statsUtils'

/** Rows, columns and the bottom line of the Team page's roster table (desktop and phone). */

export const EMPTY_TEAM_AVERAGE = {
  minutes: 0,
  fg_percentage: 0,
  ft_percentage: 0,
  three_pm: 0,
  reb: 0,
  ast: 0,
  stl: 0,
  blk: 0,
  pts: 0,
  gp: 0,
  fgm: 0,
  fga: 0,
  ftm: 0,
  fta: 0,
}

export interface RosterColumn {
  key: string
  label: string
  align: 'left' | 'center' | 'right'
  sortable: boolean
  /** A day of the schedule view. */
  day?: WeekScheduleDay
}

export function rosterStatColumns(showAverages: boolean): RosterColumn[] {
  const stat = (key: string, perGame: string, total = perGame): RosterColumn => ({
    key, label: showAverages ? perGame : total, align: 'right', sortable: true,
  })
  return [
    stat('rank', '#'),
    stat('usg_pct', 'USG%'),
    stat('minutes', 'MPG', 'Min'),
    stat('fg_percentage', 'FG%'),
    stat('fgm', 'FGM'),
    stat('fga', 'FGA'),
    stat('ft_percentage', 'FT%'),
    stat('ftm', 'FTM'),
    stat('fta', 'FTA'),
    stat('three_pm', '3PG', '3PM'),
    stat('reb', 'RPG', 'REB'),
    stat('ast', 'APG', 'AST'),
    stat('stl', 'SPG', 'STL'),
    stat('blk', 'BPG', 'BLK'),
    stat('pts', 'PPG', 'PTS'),
    stat('gp', 'GP'),
  ]
}

/** Stats view: Include tick and injury status, then the stats. Schedule view: one column per day, then the game count. */
export function rosterColumns(showSchedule: boolean, statColumns: RosterColumn[], weekDays: WeekScheduleDay[]): RosterColumn[] {
  const col = (key: string, label: string, align: RosterColumn['align'], sortable: boolean): RosterColumn => ({ key, label, align, sortable })
  return [
    col('lineup_slot', 'Slot', 'left', true),
    ...(showSchedule ? [] : [col('include', 'Include', 'center', false)]),
    col('player_name', 'Player', 'left', true),
    ...(showSchedule ? [] : [col('injury_status', 'Status', 'left', false)]),
    col('positions', 'Position', 'left', true),
    col('pro_team', 'Pro Team', 'left', true),
    ...(showSchedule
      ? [...weekDays.map(day => ({ ...col(`day:${day.date}`, day.weekday, 'center', false), day })), col('week_games', 'Games', 'center', true)]
      : statColumns),
  ]
}

const POSITION_ORDER = ['PG', 'SG', 'SF', 'PF', 'C']
const positionOrder = (positions: string[]) => {
  const at = POSITION_ORDER.indexOf(positions[0])
  return at < 0 ? 99 : at + 1
}

/** A player's usage: his own number, or the one the league list has for him. */
export function rosterUsage(player: Player, leagueUsage: ReadonlyMap<number, number>): number | null {
  return playerUsgPct(player) ?? (player.player_id != null ? leagueUsage.get(player.player_id) ?? null : null)
}

export interface RosterSortContext {
  showAverages: boolean
  opponents: Map<string, string>
  weekDays: WeekScheduleDay[]
  rankByPlayerId: TeamRosterStatMeta['rankByPlayerId']
  leagueUsage: ReadonlyMap<number, number>
}

/** The roster in the order of one column; null keeps ESPN's order. */
export function sortRoster(players: Player[], key: string | null, order: 'asc' | 'desc', ctx: RosterSortContext): Player[] {
  if (key === null) return players
  const valueOf = (p: Player): string | number => {
    if (key === 'player_name') return p.player_name
    if (key === 'pro_team') return p.pro_team
    if (key === 'lineup_slot') return lineupSlotOrder(p.lineup_slot)
    if (key === 'positions') return positionOrder(p.positions)
    if (key === 'week_games') return weekGameCount(ctx.opponents, p.pro_team, ctx.weekDays)
    if (key === 'rank') return p.player_id != null ? ctx.rankByPlayerId.get(p.player_id) ?? 9999 : 9999
    if (key === 'usg_pct') return rosterUsage(p, ctx.leagueUsage) ?? -1
    const value = p.stats[key as PlayerStatKey] ?? -1
    const perGame = ctx.showAverages && key !== 'gp' && key !== 'fg_percentage' && key !== 'ft_percentage'
    return perGame ? (p.stats.gp > 0 ? value / p.stats.gp : 0) : value
  }
  const sign = order === 'asc' ? 1 : -1
  return [...players].sort((a, b) => {
    const av = valueOf(a), bv = valueOf(b)
    return sign * (typeof av === 'string' ? av.localeCompare(bv as string) : av - (bv as number))
  })
}

const SUMMED = ['minutes', 'three_pm', 'reb', 'ast', 'stl', 'blk', 'pts', 'gp', 'fgm', 'fga', 'ftm', 'fta'] as const

/** The bottom line: per-game averages, or totals with the percentages from the summed shots. */
export function rosterTotals(players: Player[], showAverages: boolean): typeof EMPTY_TEAM_AVERAGE {
  if (players.length === 0) return EMPTY_TEAM_AVERAGE
  if (showAverages) return aggregatePlayerAverages(players)
  const totals = { ...EMPTY_TEAM_AVERAGE }
  for (const player of players) for (const key of SUMMED) totals[key] += player.stats[key]
  return {
    ...totals,
    fg_percentage: totals.fga > 0 ? totals.fgm / totals.fga : 0,
    ft_percentage: totals.fta > 0 ? totals.ftm / totals.fta : 0,
  }
}
