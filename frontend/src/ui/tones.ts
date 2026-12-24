/**
 * Colours that mean data and are used by more than one feature. Colours of a
 * single feature sit next to it in a `*.tones.ts` file.
 */

/** Playing time that is a back-to-back. */
export const B2B_FILL = 'bg-orange-400 dark:bg-orange-600'
/** A busy night, next to plain accent bars. */
export const PEAK_FILL = 'bg-blue-900 dark:bg-blue-300'
/** Second-strongest step of a blue scale. */
export const SOFT_BLUE_FILL = 'bg-blue-200 dark:bg-blue-800'

/** On the NBA floor right now. */
export const ON_COURT = { dot: 'bg-sky-400 dark:bg-sky-500', text: 'text-sky-600 dark:text-sky-400' } as const
/** Fantasy line-up of the night. */
export const LINEUP_DOT = { started: 'bg-good-solid', bench: 'bg-mark', ir: 'bg-amber-400' } as const
/** NBA injury report: probable. */
export const PROBABLE_CHIP = 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
/** Came or left by trade. */
export const TRADED_CHIP = 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300'

/** Guess feedback in the minigames. */
export const GUESS_FILL = {
  match: 'bg-green-200 dark:bg-green-800/60',
  close: 'bg-amber-200 dark:bg-amber-800/60',
} as const

/** Coloured banners, always with white text. */
export const BANNER = {
  boom: 'bg-gradient-to-r from-brand-from via-blue-700 to-violet-700 text-white',
  lines: 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 text-white',
  shooting: 'bg-gradient-to-r from-orange-600 to-red-600 text-white',
  deadline: 'bg-gradient-to-r from-red-600 to-orange-500 text-white',
} as const
