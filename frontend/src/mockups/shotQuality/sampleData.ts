// STATIC SAMPLE DATA for the shot-quality mockups. Nothing here comes from the API.
//
// Shooting rows: real player totals for the Atlanta Hawks (2026-27 regular season as
// of Dec 4, 2026). Descriptive only, no projection:
//   Baseline   the site's Baseline, unchanged: made ÷ attempted over the prior seasons in
//              our box scores (fs_player_games). Two choices, as on the board today:
//              prior 2 seasons (2024-25 + 2025-26) or last season only (2025-26).
//   luck test  σ = (season % − baseline) / √(baseline·(1 − baseline) / attempts)
// Shot-making, expected eFG%, zones and the shot chart come from ESPN play-by-play shots
// (pooled 2025-26 + 2026-27 zone-and-distance model). Fantasy owners are made up.

export const SAMPLE_AS_OF = 'Dec 4, 2026'

/** One shooting stat of one player on the regression board. */
export interface BoardRow {
  stat: 'FG%' | 'FT%' | '3P%'
  made: number
  att: number
  seasonPct: number
  /** Baseline: [prior 2 seasons, last season only], the site's made ÷ attempted. */
  base: readonly [number, number]
  attPerGame: number
  /** Actual eFG% − expected eFG% (shot-making), FG% rows only. ESPN play-by-play. */
  shotMaking?: number
  /** Change in expected eFG% vs last season (shot quality), FG% rows only. */
  xefgChange?: number
}

export interface BoardPlayer {
  id: number
  name: string
  team: string
  owner: string
  myTeam?: boolean
  injured?: boolean
  rows: BoardRow[]
}

export const BOARD: BoardPlayer[] = [
  {
    id: 1, name: 'Nickeil Alexander-Walker', team: 'ATL', owner: 'DORELIT',
    rows: [
      { stat: 'FG%', made: 141, att: 355, seasonPct: 39.7, base: [45.2, 45.9], attPerGame: 16.9,
        shotMaking: -6.0, xefgChange: 0.4 },
      { stat: '3P%', made: 68, att: 205, seasonPct: 33.2, base: [39.2, 39.9], attPerGame: 9.8 },
    ],
  },
  {
    id: 2, name: 'Corey Kispert', team: 'ATL', owner: 'Trust the process', myTeam: true,
    rows: [
      { stat: 'FG%', made: 45, att: 85, seasonPct: 52.9, base: [45.8, 46.7], attPerGame: 6.1,
        shotMaking: 12.7, xefgChange: 0.0 },
    ],
  },
  {
    id: 3, name: 'Jalen Johnson', team: 'ATL', owner: "Khachapuri's Team",
    rows: [
      { stat: 'FG%', made: 139, att: 293, seasonPct: 47.4, base: [49.2, 48.9], attPerGame: 16.3,
        shotMaking: -5.0, xefgChange: 2.0 },
    ],
  },
  {
    id: 4, name: 'CJ McCollum', team: 'ATL', owner: 'FA', injured: true,
    rows: [
      { stat: 'FG%', made: 74, att: 172, seasonPct: 43.0, base: [45.0, 45.5], attPerGame: 12.3,
        shotMaking: -1.1, xefgChange: 0.2 },
    ],
  },
  {
    id: 5, name: 'Onyeka Okongwu', team: 'ATL', owner: 'Dor’s Injured Team',
    rows: [
      { stat: 'FT%', made: 33, att: 47, seasonPct: 70.2, base: [75.8, 75.7], attPerGame: 2.2 },
    ],
  },
]

// ── Player page sample: Nickeil Alexander-Walker ──────────────────────────────

export const NAW = {
  name: 'Nickeil Alexander-Walker',
  jersey: '9',
  team: 'Atlanta Hawks',
  abbr: 'ATL',
  position: 'Guard',
  gp: 21,
}

/** Season to date vs his Baseline, one tile per shooting stat. base = [prior 2 seasons, last season]. */
export const NAW_TILES = [
  { stat: 'FG%', made: 141, att: 355, season: 39.7, base: [45.2, 45.9] },
  { stat: 'FT%', made: 77, att: 86, season: 89.5, base: [86.8, 90.2] },
  { stat: '3P%', made: 68, att: 205, season: 33.2, base: [39.2, 39.9] },
] as const

/** The board's Baseline choice, same two options and labels as Trends today. */
export const BASELINE_CHOICES = ['Prior 2 seasons', 'Last season only'] as const

/** Shot-quality ledger (eFG% units), from ESPN play-by-play: expected eFG% = league make rate
 *  for the same zone and distance over 2025-26 and 2026-27, the player's own shots left out. */
export const NAW_QUALITY = {
  lastSeason: '2025-26',
  thisSeason: '2026-27',
  xefg: [55.1, 55.5],
  efg: [56.2, 49.4],
  shotMaking: [1.1, -6.0],
  shotMakingSigma: -2.1,
  /** FG% (not eFG%) split of the box-score drop, 45.9 → 39.7. Diet effect (−0.3) from the ESPN zones:
   *  this season's zone mix at last season's zone FG%. */
  fgLast: 45.9,
  fgNow: 39.7,
  dietOnlyFg: 45.6,
}

/** Zone diet and accuracy, 2025-26 vs 2026-27 (share of FGA, FG%), from ESPN shot coordinates.
 *  `league` is the league's 2026-27 FG% in the zone; `made` and `att` are [last season, this season]. */
export const NAW_ZONES = [
  { key: 'rim', zone: 'Rim', sub: '≤ 3 ft', share: [24.5, 22.0], fg: [61.1, 57.7], att: [293, 78], made: [179, 45], league: 67.0 },
  { key: 'smr', zone: 'Short mid', sub: '4–13 ft', share: [16.2, 14.4], fg: [41.8, 35.3], att: [194, 51], made: [81, 18], league: 43.4 },
  { key: 'lmr', zone: 'Long mid', sub: '14 ft – arc', share: [6.7, 5.9], fg: [45.0, 47.6], att: [80, 21], made: [36, 10], league: 40.1 },
  { key: 'c3', zone: 'Corner 3', sub: '', share: [14.4, 18.4], fg: [48.3, 33.8], att: [172, 65], made: [83, 22], league: 36.4 },
  { key: 'ab3', zone: 'Above-break 3', sub: '', share: [38.2, 39.3], fg: [36.8, 33.1], att: [457, 139], made: [168, 46], league: 34.8 },
] as const

export type ZoneKey = (typeof NAW_ZONES)[number]['key']

/** Shot types inside each area, from ESPN's play descriptions: [last season, this season].
 *  Jumpers split as in "Threes by type" (pull-up, step-back, fade, turnaround = off the dribble;
 *  other jumpers = catch-and-shoot). Types with under 6 shots over both seasons are in "Other". */
export const NAW_ZONE_TYPES: Record<ZoneKey, readonly { kind: string; made: readonly [number, number]; att: readonly [number, number] }[]> = {
  rim: [
    { kind: 'Layup', made: [162, 37], att: [261, 65] },
    { kind: 'Dunk', made: [11, 2], att: [12, 2] },
    { kind: 'Floater', made: [1, 2], att: [9, 2] },
    { kind: 'Putback / tip', made: [3, 1], att: [6, 4] },
    { kind: 'Hook', made: [0, 3], att: [3, 4] },
    { kind: 'Other', made: [2, 0], att: [2, 1] },
  ],
  smr: [
    { kind: 'Floater', made: [30, 8], att: [69, 16] },
    { kind: 'Off the dribble', made: [25, 5], att: [60, 16] },
    { kind: 'Layup', made: [21, 4], att: [56, 13] },
    { kind: 'Hook', made: [3, 0], att: [5, 1] },
    { kind: 'Other', made: [2, 1], att: [4, 5] },
  ],
  lmr: [
    { kind: 'Off the dribble', made: [33, 9], att: [75, 19] },
    { kind: 'Other', made: [3, 1], att: [5, 2] },
  ],
  c3: [
    { kind: 'Catch-and-shoot', made: [77, 18], att: [159, 57] },
    { kind: 'Off the dribble', made: [6, 4], att: [13, 8] },
  ],
  ab3: [
    { kind: 'Catch-and-shoot', made: [116, 29], att: [296, 86] },
    { kind: 'Off the dribble', made: [52, 17], att: [161, 53] },
  ],
}

/** Games in each season of the zone numbers above: [last season, this season]. */
export const NAW_GAMES = [78, 21] as const

/** His 2026-27 shots for the chart: [x ft, y ft from the hoop, made], ESPN coordinates.
 *  `corners` = [makes, attempts] in the left and right corner. */
export const NAW_CHART: { shots: [number, number, number][]; corners: [[number, number], [number, number]] } = {
  corners: [[14, 43], [8, 22]],
  shots: [[25, 10, 1], [7, 20, 1], [27, 13, 0], [25, 0, 0], [13, 23, 1], [24, 7, 1], [38, 22, 1], [17, 15, 0], [13, 24, 0], [21, 3, 0], [35, 24, 0], [24, 1, 1], [38, 23, 0], [32, 26, 1], [12, 22, 1], [46, 15, 0], [10, 2, 0], [1, 0, 1], [17, 25, 1], [45, 15, 0], [25, 0, 1], [15, 23, 0], [22, 3, 0], [26, 2, 1], [23, 2, 1], [10, 21, 0], [33, 24, 0], [1, 3, 1], [49, 7, 0], [16, 24, 1], [34, 25, 1], [1, 2, 0], [10, 21, 1], [25, 2, 1], [33, 25, 0], [42, 20, 0], [21, 3, 0], [26, 1, 1], [3, -1, 0], [1, -1, 0], [36, 13, 1], [16, 24, 0], [20, 24, 0], [25, 0, 1], [24, 1, 1], [5, 15, 0], [15, 25, 1], [4, 15, 0], [12, 1, 1], [1, 4, 0], [26, 3, 0], [24, 4, 0], [49, 0, 0], [9, 24, 1], [33, 26, 0], [25, 13, 0], [20, 12, 0], [25, 1, 1], [27, 26, 0], [2, 0, 1], [24, 3, 0], [2, -1, 1], [4, 13, 0], [2, 0, 0], [25, 2, 1], [25, 1, 1], [40, 21, 1], [23, 1, 0], [2, 0, 1], [2, 12, 1], [7, 18, 0], [30, 11, 0], [24, 2, 0], [22, 10, 0], [7, 20, 1], [2, 0, 0], [21, 25, 0], [26, 3, 0], [16, 24, 0], [24, 0, 1], [2, 1, 0], [49, 4, 1], [25, 2, 1], [18, 24, 0], [27, 1, 1], [2, 5, 1], [38, 22, 0], [49, 6, 1], [26, 1, 1], [40, 20, 0], [2, 3, 0], [24, 0, 1], [28, 4, 0], [2, 8, 0], [23, 1, 0], [4, 15, 0], [48, 10, 0], [26, 1, 1], [45, 16, 0], [35, 23, 0], [2, -2, 0], [4, 15, 0], [19, 14, 1], [2, 3, 1], [27, 4, 0], [21, 2, 1], [48, 7, 1], [24, 6, 1], [1, 3, 0], [48, 4, 0], [1, 3, 1], [14, 1, 1], [0, 3, 1], [24, 26, 0], [42, 0, 0], [42, 18, 1], [49, 1, 1], [26, 13, 0], [25, 2, 0], [30, 3, 0], [2, 0, 1], [25, -3, 0], [5, 19, 1], [44, 18, 0], [27, 26, 1], [16, 26, 0], [2, 13, 0], [27, 3, 0], [4, 15, 0], [1, 8, 1], [2, -2, 0], [2, 5, 1], [25, 26, 1], [22, 3, 0], [5, 14, 1], [30, 4, 1], [23, 1, 0], [1, 6, 0], [23, 1, 0], [11, 28, 0], [49, -1, 0], [30, 2, 1], [26, 26, 1], [20, 27, 0], [47, 15, 1], [23, 3, 1], [48, 14, 0], [41, 23, 0], [20, 25, 1], [24, 2, 1], [4, 13, 0], [27, 2, 1], [22, 2, 0], [26, 1, 0], [41, 21, 1], [42, 19, 0], [26, 1, 0], [29, 24, 1], [13, 2, 0], [7, 21, 0], [23, 25, 1], [49, 8, 0], [42, 19, 0], [28, 13, 1], [34, 24, 0], [34, 23, 0], [20, 25, 0], [27, 4, 0], [35, 24, 0], [30, 13, 0], [32, 1, 0], [27, 1, 0], [39, 22, 1], [49, 6, 1], [11, 20, 0], [25, 2, 1], [49, -1, 0], [25, 11, 1], [49, 0, 0], [19, 25, 0], [24, 0, 1], [1, 2, 0], [27, 6, 1], [15, 23, 0], [24, 0, 1], [38, 22, 0], [28, 3, 0], [10, 19, 0], [50, 6, 0], [44, 17, 0], [12, 22, 1], [2, 3, 1], [24, 1, 0], [50, 1, 0], [48, -2, 0], [24, 1, 1], [10, 21, 0], [36, 23, 1], [2, 9, 1], [0, 3, 0], [26, 9, 1], [36, 25, 0], [26, 1, 0], [2, 2, 0], [22, 26, 0], [42, 18, 0], [24, 0, 0], [1, -1, 0], [1, -3, 0], [31, 14, 1], [42, 18, 1], [24, 1, 0], [24, 1, 1], [24, 2, 1], [39, 26, 0], [42, 21, 0], [25, 0, 1], [26, 2, 0], [38, 23, 0], [47, 15, 0], [38, 24, 0], [25, 2, 1], [31, 25, 0], [2, 1, 0], [14, 7, 0], [25, 0, 1], [25, -1, 1], [46, 14, 0], [11, 1, 1], [23, 2, 1], [10, 5, 1], [39, 21, 1], [7, 16, 0], [17, 24, 1], [23, -1, 0], [30, 26, 0], [2, -1, 0], [12, 21, 0], [16, 11, 0], [29, 17, 1], [37, 22, 1], [22, 25, 0], [19, 19, 1], [39, 19, 1], [25, 1, 1], [26, 1, 0], [36, 23, 0], [49, 10, 0], [27, 2, 1], [14, -1, 1], [16, 23, 1], [42, 19, 0], [13, 1, 0], [27, 1, 0], [24, 26, 0], [23, 2, 1], [25, 2, 1], [37, 1, 0], [9, 20, 0], [26, 1, 0], [25, 1, 1], [39, 21, 1], [27, 6, 0], [36, 12, 0], [23, 25, 0], [6, 16, 0], [39, 2, 0], [39, 21, 1], [22, 1, 1], [40, 7, 0], [7, 18, 0], [25, 0, 0], [28, 4, 1], [15, 23, 0], [2, -2, 0], [26, 1, 0], [25, 1, 1], [8, 19, 1], [25, 2, 0], [22, 11, 0], [25, 1, 0], [2, 10, 0], [33, 25, 1], [28, 1, 0], [49, -2, 1], [49, 6, 0], [32, 23, 1], [14, 10, 0], [9, 20, 1], [33, 23, 0], [25, 0, 1], [11, 21, 1], [2, 2, 0], [3, 9, 0], [2, -1, 0], [49, 7, 0], [8, 20, 0], [9, 19, 0], [29, 11, 0], [29, 2, 1], [30, 25, 1], [45, 3, 1], [29, 1, 0], [28, 26, 1], [7, 21, 0], [27, 2, 1], [13, 24, 0], [7, 22, 0], [22, 0, 0], [34, 0, 0], [26, 1, 1], [34, 24, 0], [30, 5, 0], [25, 1, 1], [10, 21, 0], [49, 0, 1], [48, -3, 1], [18, 1, 1], [13, 3, 0], [32, 16, 1], [23, 1, 0], [1, 3, 0], [23, 26, 0], [1, 2, 1], [2, 0, 0], [1, 7, 0], [6, 18, 0], [21, 4, 1], [30, 26, 0], [28, 16, 1], [4, 15, 0], [48, 0, 0], [7, 25, 0], [19, 25, 1], [14, 24, 0], [10, 21, 1], [32, 12, 0], [20, 9, 1], [39, 19, 0], [11, 1, 0], [2, 2, 0], [19, 14, 0], [26, 1, 1], [2, 3, 0], [25, 0, 0], [24, 1, 1], [25, 1, 1], [14, 23, 0], [18, 24, 0], [48, 1, 0], [11, 18, 0], [27, 1, 0], [28, 4, 0], [2, 7, 0]],
}

/** Threes by how ESPN's play text describes them: "pullup", "step back", "fade" etc. count as
 *  off the dribble; everything else as catch-and-shoot. [makes, attempts]. League 2026-27 in `league`. */
export const NAW_THREES = [
  { kind: 'Catch-and-shoot', last: [193, 455], now: [47, 143], league: 36.1 },
  { kind: 'Off the dribble', last: [58, 174], now: [21, 61], league: 33.1 },
] as const
