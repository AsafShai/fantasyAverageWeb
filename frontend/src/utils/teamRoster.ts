import type { Player } from '../types/api'
import { playerUsgPct } from './teamRosterStatMeta'
import { aggregatePlayerAverages } from './statsUtils'

/** The team's own line and a player's usage in the periods of the Team page. */

const EMPTY_TEAM_AVERAGE = {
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

/** A player's usage: his own number, or the one the league list has for him. */
export function rosterUsage(player: Player, leagueUsage: ReadonlyMap<number, number>): number | null {
  return playerUsgPct(player) ?? (player.player_id != null ? leagueUsage.get(player.player_id) ?? null : null)
}

const SUMMED = ['minutes', 'three_pm', 'reb', 'ast', 'stl', 'blk', 'pts', 'gp', 'fgm', 'fga', 'ftm', 'fta'] as const

/** The team's line: per-game averages, or totals with the percentages from the summed shots. */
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
