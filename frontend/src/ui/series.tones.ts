// Colors that tell teams apart in a chart, most distinct first.

/** Standings race: one line per fantasy team. */
export const RACE_COLORS = [
  '#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed',
  '#db2777', '#0891b2', '#65a30d', '#ea580c', '#9333ea',
  '#0d9488', '#b45309',
]

/** League history: a player's teams take these in the order he joined them, so
 *  the 2-4 teams most players have get blue, orange, green, purple. */
export const HISTORY_COLORS = [
  '#3b82f6', '#f97316', '#22a06b', '#8b5cf6', '#eab308', '#ef4444',
  '#14b8a6', '#a16207', '#6366f1', '#84cc16', '#06b6d4',
] as const
