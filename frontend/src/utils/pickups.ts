import type { Pickup, StintExit } from '../types/activity'
import { categoryValue, formatDay, type StatMode } from './leagueActivity'

export type PickupStatus = 'kept' | 'traded' | 'released'

export interface PickupRow {
  key: string
  pickup: Pickup
  /** How many times he was picked up this season. */
  count: number
  isLast: boolean
  seasonRank: number | null
}

export interface PickupFilters {
  which: 'last' | 'every'
  status: PickupStatus | 'all'
  teamId: number | null
  kind: Pickup['kind'] | 'all'
  minGames: number
}

/** A column key: one of these, or a stat category ("PTS"). */
export type PickupSortKey = 'rank' | 'season' | 'name' | 'date' | 'team' | 'now' | 'gp' | 'z' | (string & {})
export interface PickupSort {
  key: PickupSortKey
  dir: 'asc' | 'desc'
}

const LOWEST_FIRST: PickupSortKey[] = ['rank', 'season', 'name', 'team', 'now']

export function defaultSortDir(key: PickupSortKey): PickupSort['dir'] {
  return LOWEST_FIRST.includes(key) ? 'asc' : 'desc'
}

export function pickupStatus(exit: StintExit): PickupStatus {
  return exit === 'traded' || exit === 'released' ? exit : 'kept'
}

/** `pickups` as the API sends them: oldest first per player. */
export function pickupRows(pickups: Pickup[], seasonRanks: Map<number, { rank: number }>): PickupRow[] {
  const byPlayer = new Map<number, Pickup[]>()
  for (const p of pickups) {
    const own = byPlayer.get(p.player_id)
    if (own) own.push(p)
    else byPlayer.set(p.player_id, [p])
  }
  return [...byPlayer.entries()].flatMap(([id, own]) => own.map((pickup, i) => ({
    key: `${id}-${i}`,
    pickup,
    count: own.length,
    isLast: i === own.length - 1,
    seasonRank: seasonRanks.get(id)?.rank ?? null,
  })))
}

/** Rows matching every filter but the status, which has its own counts. */
export function filterPickups(rows: PickupRow[], f: Omit<PickupFilters, 'status'>): PickupRow[] {
  return rows.filter(({ pickup, isLast }) =>
    (f.which === 'every' || isLast) &&
    pickup.games_played >= f.minGames &&
    (f.teamId === null || pickup.team_id === f.teamId) &&
    (f.kind === 'all' || pickup.kind === f.kind))
}

export function sortPickups(
  rows: PickupRow[],
  sort: PickupSort,
  mode: StatMode,
  teamName: (id: number) => string,
): PickupRow[] {
  const value = ({ pickup: p, seasonRank }: PickupRow): string | number | null => {
    switch (sort.key) {
      case 'rank': return p.rank
      case 'season': return seasonRank
      case 'name': return p.name
      case 'date': return p.start
      case 'team': return teamName(p.team_id)
      case 'now': return p.now_team_id === null ? null : teamName(p.now_team_id)
      case 'gp': return p.games_played
      case 'z': return p.z
      default: return categoryValue({ gp: p.games_played, totals: p.totals }, sort.key, mode)
    }
  }
  const sign = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = value(a)
    const y = value(b)
    if (x === null || y === null) {
      if (x !== y) return x === null ? 1 : -1 // nothing to sort by: last either way
    } else {
      const order = typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y)
      if (order) return order * sign
    }
    return b.pickup.games_played - a.pickup.games_played
  })
}

/** His time with the team that picked him up, which his rank and stats cover, and how it ended. */
export function pickupPeriod(p: Pickup): string {
  if (p.exit === 'on_roster') return `${formatDay(p.start)} – today`
  const status = pickupStatus(p.exit)
  const days = p.start === p.end ? formatDay(p.start) : `${formatDay(p.start)} – ${formatDay(p.end)}`
  return status === 'kept' ? days : `${days}, ${status}`
}

/** What became of the pickup, next to the team he is on now. */
export function pickupOutcome(p: Pickup): string {
  const status = pickupStatus(p.exit)
  if (status === 'kept') return 'Still there'
  const left = `${status === 'traded' ? 'Traded' : 'Released'} ${formatDay(p.end)}`
  if (p.now_team_id === p.team_id) return `${left}, now back`
  return status === 'traded' && p.now_team_id === null ? `${left}, released later` : left
}
