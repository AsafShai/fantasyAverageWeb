import { luminance, mixColors } from '../../utils/colorUtils'

/** Out of the game: ejected or fouled out. */
export const OUT_CHIP = 'bg-red-800 text-white dark:bg-red-400 dark:text-red-950'

/** Outline and focus ring of a marker on the timeline. */
export const MARK_EDGE = {
  light: { halo: '#FFFFFF', ring: '#111827' },
  dark: { halo: '#111827', ring: '#F3F4F6' },
}

/** Team color, lifted on dark backgrounds and deepened on light ones when it would vanish. */
function barColor(hex: string, dark: boolean): string {
  const l = luminance(hex)
  if (dark && l < 0.12) return mixColors(hex, '#ffffff', 0.4)
  if (!dark && l > 0.55) return mixColors(hex, '#000000', 0.35)
  return hex
}

export interface Palette {
  bar: string
  solo: string
  dim: string
  ink: string
  track: string
  together: string
  togetherInk: string
  hatch: string
}

export function palette(teamColor: string, dark: boolean): Palette {
  const base = /^[0-9A-Fa-f]{6}$/.test(teamColor) ? `#${teamColor}` : '#6B7280'
  const bar = barColor(base, dark)
  const track = dark ? '#1F2937' : '#F3F4F6'
  return {
    bar,
    solo: mixColors(bar, track, 0.55),
    dim: mixColors(bar, track, 0.75),
    ink: luminance(bar) > 0.35 ? '#111827' : '#FFFFFF',
    track,
    together: dark ? '#34D399' : '#047857',
    togetherInk: dark ? '#052E16' : '#FFFFFF',
    hatch: dark ? 'rgba(154,164,181,0.16)' : 'rgba(91,100,116,0.22)',
  }
}

/** Colors of a foul marker. */
export interface Tone {
  bg: string
  fg: string
  bd: string
  /** Technicals and ejections are squares; fouls are round. */
  square: boolean
  /** Text color for the call's title. */
  text: string
}

export const FOUL_TONES: Record<'light' | 'dark', Record<'foul' | 'four' | 'five' | 'six' | 'tech' | 'eject', Tone>> = {
  light: {
    foul: { bg: '#FFFFFF', fg: '#111827', bd: '#4B5563', square: false, text: '#111827' },
    four: { bg: '#FDE68A', fg: '#78350F', bd: '#B45309', square: false, text: '#B45309' },
    five: { bg: '#C2410C', fg: '#FFFFFF', bd: '#9A3412', square: false, text: '#C2410C' },
    six: { bg: '#991B1B', fg: '#FFFFFF', bd: '#7F1D1D', square: false, text: '#991B1B' },
    tech: { bg: '#4B5563', fg: '#FFFFFF', bd: '#374151', square: true, text: '#374151' },
    eject: { bg: '#991B1B', fg: '#FFFFFF', bd: '#7F1D1D', square: true, text: '#991B1B' },
  },
  dark: {
    foul: { bg: '#F3F4F6', fg: '#111827', bd: '#9CA3AF', square: false, text: '#F3F4F6' },
    four: { bg: '#FCD34D', fg: '#451A03', bd: '#F59E0B', square: false, text: '#FCD34D' },
    five: { bg: '#FB923C', fg: '#431407', bd: '#F97316', square: false, text: '#FB923C' },
    six: { bg: '#F87171', fg: '#450A0A', bd: '#EF4444', square: false, text: '#F87171' },
    tech: { bg: '#9CA3AF', fg: '#111827', bd: '#D1D5DB', square: true, text: '#D1D5DB' },
    eject: { bg: '#F87171', fg: '#450A0A', bd: '#EF4444', square: true, text: '#F87171' },
  },
}
