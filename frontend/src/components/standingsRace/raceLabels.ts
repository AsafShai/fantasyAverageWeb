/** Text sizes and ranks for the Rankings Over Time chart. */

/** Lines and names of the teams that are not picked. */
export const DIM_COLOR = 'var(--ui-line-strong)'

export type Team = { team_id: number; team_name: string }

// Matches the app's Tailwind sans stack closely enough to measure label widths.
const END_LABEL_FONT = '600 11px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

// Measure rendered text width with a shared offscreen canvas so we can size the label
// gutter to the real text and truncate at word boundaries instead of mid-word.
let measureCanvas: HTMLCanvasElement | null = null

export const measureText = (text: string): number => {
  if (typeof document === 'undefined') return text.length * 6.2 // SSR fallback
  if (!measureCanvas) measureCanvas = document.createElement('canvas')
  const ctx = measureCanvas.getContext('2d')
  if (!ctx) return text.length * 6.2
  ctx.font = END_LABEL_FONT
  return ctx.measureText(text).width
}

// Show the full name if it fits; otherwise drop whole trailing words (never cutting a
// word in half). Only a single word longer than the space falls back to a hard cut.
export const fitLabel = (name: string, maxWidth: number): string => {
  if (measureText(name) <= maxWidth) return name
  const words = name.split(/\s+/)
  for (let n = words.length - 1; n >= 1; n--) {
    const candidate = words.slice(0, n).join(' ') + '…'
    if (measureText(candidate) <= maxWidth) return candidate
  }
  let s = words[0]
  while (s.length > 1 && measureText(s + '…') > maxWidth) s = s.slice(0, -1)
  return s + '…'
}

// "YYYY-MM-DD" is a calendar day: read its parts rather than new Date(),
// which parses it as UTC midnight and shows the previous day west of UTC.
export const formatDate = (dateStr: string) => {
  const [, month, day] = dateStr.slice(0, 10).split('-').map(Number)
  return `${month}/${day}`
}

export function computeBumpRanks(rows: { teamId: number; value: number }[]): Map<number, number> {
  const sorted = [...rows].sort((a, b) => b.value - a.value)
  const ranks = new Map<number, number>()
  let i = 0
  while (i < sorted.length) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1].value === sorted[i].value) j++
    const avgRank = (i + 1 + (j + 1)) / 2
    for (let k = i; k <= j; k++) ranks.set(sorted[k].teamId, avgRank)
    i = j + 1
  }
  return ranks
}
