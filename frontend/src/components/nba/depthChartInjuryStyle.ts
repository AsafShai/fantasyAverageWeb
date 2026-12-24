/** Injury badge colors on the NBA Teams depth chart (table + filter toggles). */
export const DEPTH_CHART_INJURY_CLASS: Record<string, string> = {
  Out: 'bg-chip-red text-on-chip-red',
  'Day-To-Day': 'bg-chip-orange text-on-chip-orange',
  Questionable: 'bg-chip-yellow text-on-chip-yellow',
  Doubtful: 'bg-chip-orange text-on-chip-orange',
  Probable: 'bg-chip-blue text-on-chip-blue',
}

export function depthChartInjuryClass(status: string): string {
  return DEPTH_CHART_INJURY_CLASS[status] ?? 'bg-sunken-2 text-ink-3'
}

export const DEPTH_CHART_INJURY_BADGE =
  'inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-semibold'