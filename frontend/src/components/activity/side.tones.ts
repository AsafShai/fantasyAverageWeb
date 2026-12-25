/** The two sides of a trade. */
export const SIDE_DOT = ['bg-[#2a78d6] dark:bg-[#3987e5]', 'bg-[#eb6834] dark:bg-[#d95926]'] as const

// The two sides of a trade. Validated as a categorical pair (light and dark)
// so they stay distinct for color-blind viewers; every use also carries a label.
export const SIDE_BAR = SIDE_DOT
export const SIDE_PANEL = [
  'bg-tint-blue',
  'bg-tint-orange',
] as const
