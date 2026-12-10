import type { CSSProperties } from 'react'

const Z_CAP = 2.5

/** "Murphy III", "Gilgeous-Alexander": the family name with its suffix. The
 * photo above it says which one; a full name does not fit under a photo. */
export function familyName(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length < 2) return name
  const suffix = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i
  return parts.length > 2 && suffix.test(parts[parts.length - 1]) ? parts.slice(-2).join(' ') : parts[parts.length - 1]
}

const CHIP_GROUND = [11, 17, 32]   // the poster's ink
const CHIP_UP = [74, 222, 128]      // --drc-up
const CHIP_DOWN = [239, 68, 68]     // --drc-down-fill

/** A starter's Night Z chip, in the poster's own colors: the ink at zero,
 * deepening to the poster's green by +2.5 and to its red by −2.5, so the
 * nights that made the average are the ones that light up. The number turns
 * to ink once the green is bright enough to carry it. */
export function zChipStyle(z: number): CSSProperties {
  const reach = Math.min(1, Math.abs(z) / Z_CAP)
  const depth = z === 0 ? 0 : 0.14 + 0.86 * reach
  const tint = z > 0 ? CHIP_UP : CHIP_DOWN
  const [r, g, b] = CHIP_GROUND.map((ground, index) => Math.round(ground + (tint[index] - ground) * depth))
  return { backgroundColor: `rgb(${r}, ${g}, ${b})`, color: z > 0 && depth > 0.55 ? 'rgb(11, 17, 32)' : 'rgb(255, 255, 255)' }
}
