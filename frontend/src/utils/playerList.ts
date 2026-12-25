import type { ComparisonOperator, Player, PlayerFilters, PlayerStatKey, StatFilter, TimePeriod } from '../types/api'
import { boolParam, csvParam, enumParam, isoDateParam, stringParam, type UrlParam } from '../hooks/useUrlState'
import { weekGameCount, type WeekScheduleDay } from './slateWindow'
import { passesStatFilter } from './statFilter'

/** Choices, URL, filtering and sorting of the Players list, shared by the desktop and phone tables. */

export const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'] as const

export const STATUS_OPTIONS = [
  { value: 'ONTEAM', label: 'On Team' },
  { value: 'FREEAGENT', label: 'Free Agent' },
  { value: 'WAIVERS', label: 'Waivers' },
] as const

export const STAT_OPTIONS: { value: PlayerStatKey; label: string }[] = [
  { value: 'minutes', label: 'Minutes' },
  { value: 'pts', label: 'PTS' },
  { value: 'reb', label: 'REB' },
  { value: 'ast', label: 'AST' },
  { value: 'stl', label: 'STL' },
  { value: 'blk', label: 'BLK' },
  { value: 'fg_percentage', label: 'FG%' },
  { value: 'ft_percentage', label: 'FT%' },
  { value: 'three_pm', label: '3PM' },
]

export const OPERATOR_OPTIONS: { value: ComparisonOperator; label: string }[] = [
  { value: 'eq', label: '=' },
  { value: 'gt', label: '>' },
  { value: 'gte', label: '>=' },
  { value: 'lt', label: '<' },
  { value: 'lte', label: '<=' },
]
export const operatorLabel = (o: ComparisonOperator) => OPERATOR_OPTIONS.find(x => x.value === o)?.label ?? o

const TIME_PERIODS: readonly TimePeriod[] = ['season', 'last_7', 'last_15', 'last_30', 'custom']

const STAT_KEYS = STAT_OPTIONS.map(s => s.value)
const OPERATORS = OPERATOR_OPTIONS.map(o => o.value)

const teamParam: UrlParam<string> = {
  parse: (raw) => (/^\d+$/.test(raw) ? raw : undefined),
  serialize: (value) => value,
  default: '',
}

const statFiltersParam: UrlParam<StatFilter[]> = {
  parse: (raw) => {
    const parsed: StatFilter[] = []
    for (const part of raw.split(',')) {
      const [stat, operator, value] = part.split(':')
      const numeric = Number(value)
      if (
        !STAT_KEYS.includes(stat as PlayerStatKey) ||
        !OPERATORS.includes(operator as ComparisonOperator) ||
        value === undefined ||
        value.trim() === '' ||
        !Number.isFinite(numeric)
      ) continue
      parsed.push({ stat: stat as PlayerStatKey, operator: operator as ComparisonOperator, value: numeric })
    }
    return parsed.length > 0 ? parsed : undefined
  },
  serialize: (value) => value.map(f => `${f.stat}:${f.operator}:${f.value}`).join(','),
  default: [],
}

export const PLAYERS_URL_SCHEMA = {
  q: stringParam(),
  pos: csvParam<string>(POSITIONS),
  status: csvParam<string>(STATUS_OPTIONS.map(s => s.value)),
  team: teamParam,
  period: enumParam<TimePeriod>(TIME_PERIODS, 'season'),
  from: isoDateParam(),
  to: isoDateParam(),
  slate: isoDateParam(),
  onslate: boolParam(false),
  avg: boolParam(true),
  sf: statFiltersParam,
}

/**
 * The players that pass every filter. `slateTeams` is the NBA teams playing on the
 * picked slate, null when that is not known yet, or 'any' when the slate does not matter.
 */
export function filterPlayers(
  players: Player[],
  filters: PlayerFilters,
  search: string | undefined,
  showAverages: boolean,
  slateTeams: ReadonlySet<string> | null | 'any',
): Player[] {
  return players.filter(player => {
    if (search) {
      const text = search.toLowerCase()
      const matchesName = player.player_name.toLowerCase().includes(text)
      const matchesTeam = player.pro_team.toLowerCase().includes(text)
      const matchesPosition = player.positions.some(p =>
        p.toLowerCase().includes(text)
      )
      if (!matchesName && !matchesTeam && !matchesPosition) return false
    }

    if (filters.positions?.length) {
      if (!filters.positions.some(p => player.positions.includes(p))) {
        return false
      }
    }

    if (filters.status?.length) {
      if (!filters.status.includes(player.status)) return false
    }

    if (filters.team_id !== undefined && filters.team_id !== null) {
      if (player.team_id !== filters.team_id) return false
    }

    if (slateTeams !== 'any' && !slateTeams?.has(player.pro_team)) {
      return false
    }

    if (filters.stat_filters?.length) {
      for (const filter of filters.stat_filters) {
        if (!passesStatFilter(player, filter, showAverages)) return false
      }
    }

    return true
  })
}

/** Where a player is: his fantasy team, free agent or waivers. */
export function playerTeamLabel(player: Pick<Player, 'status' | 'team_id'>, teamMap: ReadonlyMap<number, string>): string {
  if (player.status === 'ONTEAM' && player.team_id !== 0) return teamMap.get(player.team_id) || 'Unknown Team'
  if (player.status === 'FREEAGENT') return 'Free Agent'
  if (player.status === 'WAIVERS') return 'Waivers'
  return 'Unknown'
}

const isPercentage = (key: string) => key === 'fg_percentage' || key === 'ft_percentage'

/** One stat as the table shows it: per game or total, and the shooting percentages as they are. */
export function shownStat(player: Player, key: PlayerStatKey, showAverages: boolean): number {
  const value = player.stats[key]
  if (!showAverages || key === 'gp' || isPercentage(key)) return value
  return player.stats.gp > 0 ? value / player.stats.gp : 0
}

export interface PlayerSortContext {
  showAverages: boolean
  teamMap: ReadonlyMap<number, string>
  opponents: Map<string, string>
  weekDays: WeekScheduleDay[]
}

/** The rows in the order of one column. */
export function sortPlayers(players: Player[], key: string, dir: 'asc' | 'desc', ctx: PlayerSortContext): Player[] {
  const valueOf = (p: Player): string | number => {
    if (key === 'player_name') return p.player_name
    if (key === 'pro_team') return p.pro_team
    if (key === 'team_id') return playerTeamLabel(p, ctx.teamMap)
    if (key === 'week_games') return weekGameCount(ctx.opponents, p.pro_team, ctx.weekDays)
    if (key in p.stats) return shownStat(p, key as PlayerStatKey, ctx.showAverages)
    return 0
  }
  return [...players].sort((a, b) => {
    const av = valueOf(a), bv = valueOf(b)
    return dir === 'asc' ? (av > bv ? 1 : -1) : av < bv ? 1 : -1
  })
}
