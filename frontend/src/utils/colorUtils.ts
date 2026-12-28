/** '#1d4ed8' → [29, 78, 216] */
export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Color between two hex colors: 0 is the first, 1 is the second. */
export function mixColors(from: string, to: string, t: number): string {
  const a = hexToRgb(from)
  const b = hexToRgb(to)
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance(hex: string): number {
  return rgbLuminance(hexToRgb(hex))
}

function rgbLuminance(rgb: number[]): number {
  const weights = [0.2126, 0.7152, 0.0722]
  return rgb.reduce((sum, v, i) => {
    const c = v / 255
    return sum + weights[i] * (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
  }, 0)
}

export const getHeatmapColor = (normalizedValue: number, isDark = false): string => {
  const adjustedValue = normalizedValue < 0.5
    ? 0.5 * Math.pow(normalizedValue * 2, 1.5)
    : 1 - 0.5 * Math.pow((1 - normalizedValue) * 2, 1.5);

  if (isDark) {
    // Dark mode: muted palette, darker midpoint so white cells don't glare
    // Red end: deep muted red   Mid: dark slate   Green end: muted teal-green
    if (adjustedValue <= 0.5) {
      const ratio = adjustedValue * 2;
      const r = Math.round(153 + (45 - 153) * ratio);  // 153→45
      const g = Math.round(27  + (55 - 27)  * ratio);  // 27→55
      const b = Math.round(27  + (72 - 27)  * ratio);  // 27→72
      return `rgb(${r}, ${g}, ${b})`;
    } else {
      const ratio = (adjustedValue - 0.5) * 2;
      const r = Math.round(45  + (22  - 45)  * ratio); // 45→22
      const g = Math.round(55  + (160 - 55)  * ratio); // 55→160
      const b = Math.round(72  + (75  - 72)  * ratio); // 72→75
      return `rgb(${r}, ${g}, ${b})`;
    }
  }

  if (adjustedValue <= 0.5) {
    const ratio = adjustedValue * 2;
    const r = Math.round(215 + (255 - 215) * ratio);
    const g = Math.round(48 + (255 - 48) * ratio);
    const b = Math.round(39 + (255 - 39) * ratio);
    return `rgb(${r}, ${g}, ${b})`;
  } else {
    const ratio = (adjustedValue - 0.5) * 2;
    const r = Math.round(255 - (255 - 34) * ratio);
    const g = Math.round(255 - (255 - 197) * ratio);
    const b = Math.round(255 - (255 - 94) * ratio);
    return `rgb(${r}, ${g}, ${b})`;
  }
}

/** A category z-score as a heatmap color: dark red at −2.5, white at 0, bold green at +2.5. */
export function zScoreHeatColor(z: number, cap = 2.5, isDark = false): string {
  const clamped = Math.max(-cap, Math.min(cap, z))
  return getHeatmapColor((clamped + cap) / (2 * cap), isDark)
}

/** Black and white read equally well on a color of this luminance (WCAG contrast). */
const EVEN_CONTRAST = 0.179

/** A heatmap cell with small text on it: its color, and black or white, whichever reads better there. */
export function heatCellStyle(normalizedValue: number, isDark = false): { backgroundColor: string; color: string } {
  const backgroundColor = getHeatmapColor(normalizedValue, isDark)
  const rgb = backgroundColor.match(/\d+/g)!.map(Number)
  return { backgroundColor, color: rgbLuminance(rgb) > EVEN_CONTRAST ? 'black' : 'white' }
}

export const getTextColor = (normalizedValue: number, isDark = false): string => {
  if (isDark) {
    if (normalizedValue < 0.3 || normalizedValue > 0.7) return 'white';
    return '#cbd5e1';
  }
  if (normalizedValue < 0.25 || normalizedValue > 0.75) return 'white';
  return 'black';
}
