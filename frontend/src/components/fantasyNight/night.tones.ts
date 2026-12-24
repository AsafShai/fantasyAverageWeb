import type { CategoryTone, NightTone } from './fantasyNight'

/** Tile wash, border and Z ink for each step of Night Z. */
export const NIGHT_TONE_CLASS: Record<NightTone, { tile: string; border: string; ink: string; swatch: string }> = {
  great: {
    tile: 'bg-chip-emerald',
    border: 'border-line-emerald-strong',
    ink: 'text-good-strong',
    swatch: 'bg-emerald-200 border-emerald-300 dark:bg-emerald-800 dark:border-emerald-600',
  },
  good: {
    tile: 'bg-tint-emerald',
    border: 'border-line-emerald',
    ink: 'text-good',
    swatch: 'bg-tint-emerald border-line-emerald',
  },
  even: {
    tile: 'bg-sunken',
    border: 'border-line',
    ink: 'text-ink-3',
    swatch: 'bg-sunken border-line',
  },
  poor: {
    tile: 'bg-tint-rose',
    border: 'border-line-rose',
    ink: 'text-bad',
    swatch: 'bg-tint-rose border-line-rose',
  },
  awful: {
    tile: 'bg-rose-100 dark:bg-rose-900/45',
    border: 'border-line-rose-strong',
    ink: 'text-bad-strong',
    swatch: 'bg-rose-200 border-rose-300 dark:bg-rose-800 dark:border-rose-600',
  },
}

/** Category cell wash and Z ink for each step of category Z. */
export const CELL_CLASS: Record<CategoryTone, { wash: string; ink: string }> = {
  great: { wash: 'bg-emerald-200/70 dark:bg-emerald-700/55', ink: 'text-on-chip-emerald' },
  up: { wash: 'bg-emerald-100/70 dark:bg-emerald-800/40', ink: 'text-good-strong' },
  flat: { wash: 'bg-gray-100/70 dark:bg-white/[0.04]', ink: 'text-ink-4' },
  down: { wash: 'bg-rose-100/70 dark:bg-rose-800/35', ink: 'text-bad-strong' },
  awful: { wash: 'bg-rose-200/70 dark:bg-rose-700/55', ink: 'text-rose-800 dark:text-rose-200' },
}
