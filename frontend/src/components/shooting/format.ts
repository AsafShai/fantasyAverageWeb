import type { ShotLayer, ShotZoneKey } from '../../types/api'

/** "+1.23" / "−0.40" with a true minus sign. */
export function signed(v: number, decimals = 2): string {
  return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(decimals)}`
}

export const NORMAL_SIGMA = 1.5

/** Plain-words reading of the luck test (|σ| ≥ 1.5 is outside the normal range). */
export function verdict(sigma: number, k = NORMAL_SIGMA): string {
  if (sigma <= -k) return 'Unusually cold'
  if (sigma >= k) return 'Unusually hot'
  return 'Normal ups and downs'
}

export function pctOf(made: number, att: number): number | null {
  return att ? (made / att) * 100 : null
}

export function fmtPct(v: number | null | undefined, decimals = 1): string {
  return v == null ? '–' : v.toFixed(decimals)
}

/** Area names and ranges, as in the original Shot Quality write-up. */
export const ZONES: Record<ShotZoneKey, { name: string; sub: string }> = {
  rim: { name: 'Rim', sub: '≤ 3 ft' },
  smr: { name: 'Short mid', sub: '4–13 ft' },
  lmr: { name: 'Long mid', sub: '14 ft – arc' },
  c3: { name: 'Corner 3', sub: 'sideline' },
  ab3: { name: 'Above-break 3', sub: 'wings and top' },
}

/** Shot difficulty and makes vs the league need this many shots (MIN_QUALITY_FGA in the backend). */
export const MIN_QUALITY_SHOTS = 50

/** Expected eFG% moving this much or more reads as easier / harder shots. */
export const SAME_SHOTS = 1

/** "Same shots, fewer makes." from shot quality and shot-making, both seasons. Null without both. */
export function headline(layer: ShotLayer | null): string | null {
  const [last, now] = layer?.quality ?? []
  if (last?.xefg == null || now?.xefg == null || last.shot_making == null || now.shot_making == null) return null
  const dq = now.xefg - last.xefg
  const dm = now.shot_making - last.shot_making
  const shots = Math.abs(dq) < SAME_SHOTS ? 'Same shots' : dq > 0 ? 'Easier shots' : 'Harder shots'
  const makes = Math.abs(dm) < 2 ? 'about as many go in' : dm > 0 ? 'more go in' : 'fewer go in'
  return `${shots}, ${makes}.`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** '2026-12-04' → 'Dec 4' (no time zone shift: the date is read as written). */
export function fmtDay(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  return m >= 1 && m <= 12 && d ? `${MONTHS[m - 1]} ${d}` : iso
}

/** "6.0 below" / "1.1 above" / "Even": makes against the league on the same shots, eFG% points. */
export function vsLeague(v: number): string {
  return Math.abs(v) < 0.05 ? 'Even' : `${Math.abs(v).toFixed(1)} ${v > 0 ? 'above' : 'below'}`
}

export function shotsWord(dq: number | null | undefined): string {
  if (dq == null) return ''
  return Math.abs(dq) < SAME_SHOTS ? 'same shots' : dq > 0 ? 'easier shots' : 'harder shots'
}
