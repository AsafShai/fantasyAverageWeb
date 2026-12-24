/** Text and switches on the blue bar above the table: same in light and dark. */
export const ON_BAR = {
  up: 'text-emerald-200',
  down: 'text-red-200',
  on: 'bg-white text-slate-900',
  periods: '[&_.pr-period-btn]:!border-white/35 [&_.pr-period-btn]:!bg-accent-deep/50 [&_.pr-period-btn]:!text-white [&_.pr-period-on]:!border-white [&_.pr-period-on]:!bg-white [&_.pr-period-on]:!text-slate-900',
  off: 'bg-accent-deep/50 text-white hover:bg-accent-deep/70',
} as const

/** Counters above the table. */
export const COUNTER = {
  pace: {
    box: 'border-amber-300 bg-tint-amber dark:border-amber-600',
    icon: 'bg-amber-200 dark:bg-amber-800',
    value: 'text-amber-950 dark:text-amber-50',
  },
  days: {
    box: 'border-emerald-300 bg-tint-emerald dark:border-emerald-600',
    icon: 'bg-emerald-200 dark:bg-emerald-800',
    value: 'text-emerald-950 dark:text-emerald-50',
  },
} as const
