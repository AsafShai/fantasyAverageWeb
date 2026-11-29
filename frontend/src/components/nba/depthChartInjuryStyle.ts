/** Injury badge colors on the NBA Teams depth chart (table + filter toggles). */
export const DEPTH_CHART_INJURY_CLASS: Record<string, string> = {
  Out: 'bg-red-100 text-red-800',
  'Day-To-Day': 'bg-orange-100 text-orange-800',
  Questionable: 'bg-yellow-100 text-yellow-800',
  Doubtful: 'bg-orange-100 text-orange-800',
  Probable: 'bg-blue-100 text-blue-800',
}

export function depthChartInjuryClass(status: string): string {
  return DEPTH_CHART_INJURY_CLASS[status] ?? 'bg-gray-100 text-gray-700'
}

export const DEPTH_CHART_INJURY_BADGE =
  'inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-semibold'