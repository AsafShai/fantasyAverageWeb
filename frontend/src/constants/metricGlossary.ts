export interface MetricInfo {
  title: string
  body: string
  formula?: string
}

export const METRIC_GLOSSARY = {
  totalZ: {
    title: 'Z-score columns',
    body: 'How far above average, overall or per category. Higher is better. Green = above average, red = below.',
    formula: '0 = average',
  },
  categoryZ: {
    title: 'Category Z-score',
    body: 'How far above average in this stat. Green = above, red = below.',
  },
  slotRate: {
    title: 'Slot rate',
    body: 'Games used here vs the NBA average pace. High = burning this slot fast.',
  },
  slotMax: {
    title: 'Slot max',
    body: "Most games this slot can still reach. Below cap means that ceiling's gone.",
  },
  slotEstimated: {
    title: 'Slot estimated',
    body: 'Realistic projection for this slot by season end — plan around this number.',
  },
  scheduleTotal: {
    title: 'Total games',
    body: 'Published regular-season games for this team in the schedule currently available from ESPN.',
  },
  scheduleLeft: {
    title: 'Games left',
    body: 'Published regular-season games from today on. Games already played are not counted.',
  },
  scheduleB2BLeft: {
    title: 'Back-to-backs left',
    body: 'Back-to-backs from today on: games played with no rest day since the previous game.',
  },
  scheduleHighVolumeLeft: {
    title: 'High-volume games left',
    body: 'Games from today on that fall on nights with at least 10 NBA games league-wide.',
  },
  scheduleB2B: {
    title: 'Back-to-backs',
    body: 'Games played with no rest day since the previous game. A back-to-back has rest days = 0.',
  },
  b2bRestSatOnce: {
    title: 'How to read this',
    body: 'Only completed two-game back-to-backs. Players appear when they sat one game and played 15+ minutes in the other.',
    formula: 'x/y = rest splits ÷ B2Bs with any minutes. Yellow = rested one game (15+); green = played both.',
  },
  scheduleHighVolume: {
    title: 'High-volume games',
    body: 'Games on nights with at least 10 NBA games league-wide. This is a sparse slate-density flag, not a recommendation.',
  },
  slateSize: {
    title: 'Games per night',
    body: 'NBA games league-wide on that date. Fifteen is the theoretical maximum; a real night runs 2 to 13.',
  },
  slateDelta: {
    title: 'Games vs typical',
    body: 'Whole games above or below the count most teams have in this window. A dash means ordinary. Over short windows almost every team is ordinary, so this only separates the extremes.',
  },
  slateB2B: {
    title: 'Back-to-backs in window',
    body: 'Games this team plays on the night straight after another game, inside the selected window.',
  },
} as const satisfies Record<string, MetricInfo>

export type MetricKey = keyof typeof METRIC_GLOSSARY
