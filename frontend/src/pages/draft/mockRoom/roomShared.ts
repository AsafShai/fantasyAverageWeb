import { LAST_YEAR_COLS } from '../../../utils/adp'
import type { MockSessionPlayer } from '../../../utils/mockDraft'
import type { AdpIndexPlayer } from '../../../types/api'

/** Small helpers of the mock draft room. */

export const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'] as const
export const FILTER_POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C', 'G', 'F'] as const

export function matchesPositionFilter(positions: string[], filter: string): boolean {
  const pos = positions.map((p) => p.toUpperCase())
  if (filter === 'G') return pos.some((p) => p === 'PG' || p === 'SG' || p === 'G')
  if (filter === 'F') return pos.some((p) => p === 'SF' || p === 'PF' || p === 'F')
  return pos.includes(filter)
}

export type PlayerSortKey = 'rk' | 'name' | (typeof LAST_YEAR_COLS)[number]['key']
export type SortDir = 'asc' | 'desc'

export function asIndex(player: MockSessionPlayer): AdpIndexPlayer {
  return {
    id: player.id,
    espn_id: player.espn_id,
    name: player.name,
    team_abbr: player.team_abbr,
    positions: player.positions,
    blend: null,
    blend_rank: null,
    ranking_blend: null,
    ranking_blend_rank: null,
    fringe: false,
  }
}

export function espnHeadshotUrl(espnId: number | null | undefined): string | null {
  if (espnId == null || espnId <= 0) return null
  return `https://a.espncdn.com/i/headshots/nba/players/full/${espnId}.png`
}

export function playerPhotoUrl(player: { photo_url?: string | null; espn_id: number | null }): string | null {
  return player.photo_url || espnHeadshotUrl(player.espn_id)
}

export function lastName(name: string): string {
  return name.split(' ').slice(-1)[0] || name
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

/** Pick messages: how long one stays, and how many show at once. */
export const TOAST_MS = 5000
export const TOAST_MAX = 10
