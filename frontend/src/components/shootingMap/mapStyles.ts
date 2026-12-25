

/** Controls and list rows of the Player Scatter Map. */

export const ROW_LABEL = 'w-[84px] text-xs font-semibold tracking-wider uppercase text-ink-4'

// Site control styles (same classes as Trends / Player Rankings).
export const SEG_GROUP = 'flex rounded-lg border border-line-strong overflow-hidden text-xs sm:text-sm'

export const pill = (on: boolean) =>
  `min-h-8 px-3 rounded-full border text-compact font-semibold whitespace-nowrap ${on ? 'border-accent bg-accent text-white' : 'border-line-strong bg-surface text-ink-3 hover:bg-sunken'}`
