// STATIC SAMPLE DATA for the shot-quality mockups. Nothing here comes from the API.
//
// Shooting rows: real player totals for the Atlanta Hawks (2025-26 and 2026-27
// regular season, as of Dec 4, 2026), run through the proposed method:
//   3P%  proj = (3PM + prior·750) / (3PA + 750)
//   2P%  proj = (2PM + prior·600) / (2PA + 600)
//   FG%  proj = 3PA share · proj 3P% + (1 − 3PA share) · proj 2P%
//   FT%  proj = (FTM + prior·300) / (FTA + 300)
//   σ    = (season % − mix-adjusted baseline) / √(p(1−p)/n)
// Priors here are last season with Atlanta (NAW: the 2-season blend from the
// analysis page). Shot-making, expected eFG%, zones and the shot chart come from
// ESPN play-by-play shots (pooled 2025-26 + 2026-27 zone-and-distance model). Category z-scores use placeholder pool constants, so their
// size is illustrative; the real feature would use the Player Rankings pool.
// Fantasy owners are made up.

export const SAMPLE_AS_OF = 'Dec 4, 2026'

/** One shooting stat of one player on the regression board. */
export interface BoardRow {
  stat: 'FG%' | 'FT%' | '3P%'
  made: number
  att: number
  seasonPct: number
  /** Last season's accuracy on this season's 2-pt/3-pt mix (FG%), or the plain prior. */
  baselinePct: number
  projPct: number
  /** Standard deviations of the season-vs-baseline gap, binomial. */
  sigma: number
  attPerGame: number
  /** Actual eFG% − expected eFG% (shot-making), FG% rows only. ESPN play-by-play. */
  shotMaking?: number
  /** Change in expected eFG% vs last season (shot quality), FG% rows only. */
  xefgChange?: number
  /** The category this stat moves in the user's z-scores. */
  cat: 'FG%' | 'FT%' | '3PM'
  zNow: number
  zRos: number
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
      { stat: 'FG%', made: 141, att: 355, seasonPct: 39.7, baselinePct: 45.2, projPct: 43.2, sigma: -2.1, attPerGame: 16.9,
        shotMaking: -6.0, xefgChange: 0.4, cat: 'FG%', zNow: -1.64, zRos: -0.91 },
      { stat: '3P%', made: 68, att: 205, seasonPct: 33.2, baselinePct: 38.5, projPct: 37.4, sigma: -1.6, attPerGame: 9.8,
        cat: '3PM', zNow: 1.64, zRos: 2.06 },
    ],
  },
  {
    id: 2, name: 'Corey Kispert', team: 'ATL', owner: 'Trust the process', myTeam: true,
    rows: [
      { stat: 'FG%', made: 45, att: 85, seasonPct: 52.9, baselinePct: 42.5, projPct: 43.2, sigma: 1.9, attPerGame: 6.1,
        shotMaking: 12.7, xefgChange: 0.0, cat: 'FG%', zNow: 0.41, zRos: -0.33 },
    ],
  },
  {
    id: 3, name: 'Jalen Johnson', team: 'ATL', owner: "Khachapuri's Team",
    rows: [
      { stat: 'FG%', made: 139, att: 293, seasonPct: 47.4, baselinePct: 49.3, projPct: 49.3, sigma: -0.6, attPerGame: 16.3,
        shotMaking: -5.0, xefgChange: 2.0, cat: 'FG%', zNow: -0.01, zRos: 0.36 },
    ],
  },
  {
    id: 4, name: 'CJ McCollum', team: 'ATL', owner: 'FA', injured: true,
    rows: [
      { stat: 'FG%', made: 74, att: 172, seasonPct: 43.0, baselinePct: 45.7, projPct: 45.4, sigma: -0.7, attPerGame: 12.3,
        shotMaking: -1.1, xefgChange: 0.2, cat: 'FG%', zNow: -0.69, zRos: -0.33 },
    ],
  },
  {
    id: 5, name: 'Onyeka Okongwu', team: 'ATL', owner: 'Dor’s Injured Team',
    rows: [
      { stat: 'FT%', made: 33, att: 47, seasonPct: 70.2, baselinePct: 75.7, projPct: 75.0, sigma: -0.9, attPerGame: 2.2,
        cat: 'FT%', zNow: -0.42, zRos: -0.20 },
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

/** Season to date vs rest-of-season projection, one tile per shooting stat. */
export const NAW_TILES = [
  { stat: 'FG%', made: 141, att: 355, season: 39.7, proj: 43.2, low: 41.9, high: 44.5, sigma: -2.1, note: 'Below his level beyond luck' },
  { stat: 'FT%', made: 77, att: 86, season: 89.5, proj: 90.0, low: 88.6, high: 91.4, sigma: -0.2, note: 'On his level' },
  { stat: '3P%', made: 68, att: 205, season: 33.2, proj: 37.4, low: 36.2, high: 38.5, sigma: -1.6, note: 'Cold, near the luck band' },
]

/** Per-game counting impact of the projection (3PM and PTS follow the makes). */
export const NAW_ROS_LINE = { threePmNow: 3.2, threePmRos: 3.6, ptsNow: 20.3, ptsRos: 21.9 }

/** Shot-quality ledger (eFG% units), from ESPN play-by-play: expected eFG% = league make rate
 *  for the same zone and distance over 2025-26 and 2026-27, the player's own shots left out. */
export const NAW_QUALITY = {
  lastSeason: '2025-26',
  thisSeason: '2026-27',
  xefg: [55.1, 55.5],
  efg: [56.2, 49.4],
  shotMaking: [1.1, -6.0],
  shotMakingSigma: -2.1,
  shotMakingRos: -0.7,
  /** FG% (not eFG%) split of the box-score drop, 45.9 → 39.7. Diet effect (−0.3) from the ESPN zones:
   *  this season's zone mix at last season's zone FG%. */
  fgLast: 45.9,
  fgNow: 39.7,
  dietOnlyFg: 45.6,
}

/** Zone diet and accuracy, 2025-26 vs 2026-27 (share of FGA, FG%), from ESPN shot coordinates.
 *  `league` is the league's 2026-27 FG% in the zone; `made` is his makes this season. */
export const NAW_ZONES = [
  { key: 'rim', zone: 'Rim', sub: '≤ 3 ft', share: [24.5, 22.0], fg: [61.1, 57.7], att: [293, 78], made: 45, league: 67.0 },
  { key: 'smr', zone: 'Short mid', sub: '4–13 ft', share: [16.2, 14.4], fg: [41.8, 35.3], att: [194, 51], made: 18, league: 43.4 },
  { key: 'lmr', zone: 'Long mid', sub: '14 ft – arc', share: [6.7, 5.9], fg: [45.0, 47.6], att: [80, 21], made: 10, league: 40.1 },
  { key: 'c3', zone: 'Corner 3', sub: '', share: [14.4, 18.4], fg: [48.3, 33.8], att: [172, 65], made: 22, league: 36.4 },
  { key: 'ab3', zone: 'Above-break 3', sub: '', share: [38.2, 39.3], fg: [36.8, 33.1], att: [457, 139], made: 46, league: 34.8 },
] as const

/** Category z-scores for the Fantasy Value card, actual vs ROS-regressed. */
export const NAW_Z: { cat: string; now: number; ros: number }[] = [
  { cat: 'FG%', now: -1.64, ros: -0.91 },
  { cat: 'FT%', now: 0.82, ros: 0.87 },
  { cat: '3PM', now: 1.64, ros: 2.06 },
  { cat: 'REB', now: -0.9, ros: -0.9 },
  { cat: 'AST', now: -0.3, ros: -0.3 },
  { cat: 'STL', now: 0.6, ros: 0.6 },
  { cat: 'BLK', now: -0.6, ros: -0.6 },
  { cat: 'PTS', now: 1.3, ros: 1.5 },
]

export const NAW_RANK = { now: 84, ros: 61, pool: 300 }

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
