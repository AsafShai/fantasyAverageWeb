// Half-court geometry shared by the Shooting tab's chart (ShotChart) and the
// Shooting share image. ESPN play-by-play feet: basket at x 25, y ≈ 1.
import type { ShotZoneKey } from '../../types/api'

export const BASKET_Y = 5.25 // real court: hoop centre 5.25 ft from the baseline
export const ARC_R = 23.75
export const CORNER_X = 3
export const BREAK_Y = BASKET_Y + Math.sqrt(ARC_R ** 2 - (25 - CORNER_X) ** 2) // ≈ 14.2 ft
export const DEPTH = 32 // ft of court shown
const S = 10 // svg units per ft
export const RIM_R = 4 // drawn rings; ESPN gives whole feet, so "≤ 3 ft" is anything under 4
export const SHORT_R = 14

export const px = (ft: number) => ft * S
/** ESPN y is measured from the hoop (≈ 1); move it to baseline feet and clamp shots behind the board. */
export const courtY = (espnY: number) => Math.max(0.4, espnY - 1 + BASKET_Y)

/** Inside the three-point line: up the corner lines, then the arc. */
export const insideArc = [
  `M${px(CORNER_X)} 0`, `L${px(CORNER_X)} ${px(BREAK_Y)}`,
  `A${px(ARC_R)} ${px(ARC_R)} 0 0 0 ${px(50 - CORNER_X)} ${px(BREAK_Y)}`,
  `L${px(50 - CORNER_X)} 0`, 'Z',
].join(' ')
const ring = (r: number) =>
  `M${px(25 - r)} ${px(BASKET_Y)} a${px(r)} ${px(r)} 0 1 0 ${px(2 * r)} 0 a${px(r)} ${px(r)} 0 1 0 ${-px(2 * r)} 0 Z`
export const court = `M0 0 H${px(50)} V${px(DEPTH)} H0 Z`
const corners = `M0 0 H${px(CORNER_X)} V${px(BREAK_Y)} H0 Z M${px(50 - CORNER_X)} 0 H${px(50)} V${px(BREAK_Y)} H${px(50 - CORNER_X)} Z`

/** Each area as one path, holes cut with the even-odd rule. Court + area (even-odd) = everything else. */
export const SHAPE: Record<ShotZoneKey, string> = {
  rim: ring(RIM_R),
  smr: `${ring(SHORT_R)} ${ring(RIM_R)}`,
  lmr: `${insideArc} ${ring(SHORT_R)}`,
  c3: corners,
  ab3: `${court} ${insideArc} ${corners}`,
}

/** Corner threes by side, [made, attempts] (ESPN x < 25 = left on the chart). */
export function cornerShots(points: number[][], left: boolean): readonly [number, number] {
  const c = points.filter(([x, y, , three]) => three && y <= 8 && (x < 25) === left)
  return [c.filter(p => p[2]).length, c.length] as const
}
