// STATIC SAMPLE DATA for the shot-quality mockups. Nothing here comes from the API.
//
// Shooting rows: real PBP Stats player totals for the Atlanta Hawks (2025-26 and
// 2026-27 regular season, pulled Dec 4, 2026), run through the proposed method:
//   3P%  proj = (3PM + prior·750) / (3PA + 750)
//   2P%  proj = (2PM + prior·600) / (2PA + 600)
//   FG%  proj = 3PA share · proj 3P% + (1 − 3PA share) · proj 2P%
//   FT%  proj = (FTM + prior·300) / (FTA + 300)
//   σ    = (season % − mix-adjusted baseline) / √(p(1−p)/n)
// Priors here are last season with Atlanta (NAW: the 2-season blend from the
// analysis page). Category z-scores use placeholder pool constants, so their
// size is illustrative; the real feature would use the Player Rankings pool.
// Fantasy owners are made up.

export const SAMPLE_AS_OF = 'Dec 4, 2026'

export type Call = 'buy' | 'sell' | 'noise' | 'diet'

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
  /** PBP Stats: actual eFG% − expected eFG% (shot-making), FG% rows only. */
  shotMaking?: number
  /** Change in PBP expected eFG% vs last season (shot quality), FG% rows only. */
  xefgChange?: number
  /** The category this stat moves in the user's z-scores. */
  cat: 'FG%' | 'FT%' | '3PM'
  zNow: number
  zRos: number
  call: Call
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
        shotMaking: -7.0, xefgChange: 0.2, cat: 'FG%', zNow: -1.64, zRos: -0.91, call: 'buy' },
      { stat: '3P%', made: 68, att: 205, seasonPct: 33.2, baselinePct: 38.5, projPct: 37.4, sigma: -1.6, attPerGame: 9.8,
        cat: '3PM', zNow: 1.64, zRos: 2.06, call: 'buy' },
    ],
  },
  {
    id: 2, name: 'Corey Kispert', team: 'ATL', owner: 'Trust the process', myTeam: true,
    rows: [
      { stat: 'FG%', made: 45, att: 85, seasonPct: 52.9, baselinePct: 42.5, projPct: 43.2, sigma: 1.9, attPerGame: 6.1,
        shotMaking: 12.3, xefgChange: -1.1, cat: 'FG%', zNow: 0.41, zRos: -0.33, call: 'sell' },
    ],
  },
  {
    id: 3, name: 'Jalen Johnson', team: 'ATL', owner: "Khachapuri's Team",
    rows: [
      { stat: 'FG%', made: 139, att: 293, seasonPct: 47.4, baselinePct: 49.3, projPct: 49.3, sigma: -0.6, attPerGame: 16.3,
        shotMaking: -6.3, xefgChange: 2.8, cat: 'FG%', zNow: -0.01, zRos: 0.36, call: 'noise' },
    ],
  },
  {
    id: 4, name: 'CJ McCollum', team: 'ATL', owner: 'FA', injured: true,
    rows: [
      { stat: 'FG%', made: 74, att: 172, seasonPct: 43.0, baselinePct: 45.7, projPct: 45.4, sigma: -0.7, attPerGame: 12.3,
        shotMaking: -1.9, xefgChange: -0.5, cat: 'FG%', zNow: -0.69, zRos: -0.33, call: 'noise' },
    ],
  },
  {
    id: 5, name: 'Onyeka Okongwu', team: 'ATL', owner: 'Dor’s Injured Team',
    rows: [
      { stat: 'FT%', made: 33, att: 47, seasonPct: 70.2, baselinePct: 75.7, projPct: 75.0, sigma: -0.9, attPerGame: 2.2,
        cat: 'FT%', zNow: -0.42, zRos: -0.20, call: 'noise' },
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
  { stat: 'FG%', made: 141, att: 355, season: 39.7, proj: 43.2, low: 41.9, high: 44.5, sigma: -2.1, note: 'Below his level beyond luck', tone: 'buy' as Call },
  { stat: 'FT%', made: 77, att: 86, season: 89.5, proj: 90.0, low: 88.6, high: 91.4, sigma: -0.2, note: 'On his level', tone: 'noise' as Call },
  { stat: '3P%', made: 68, att: 205, season: 33.2, proj: 37.4, low: 36.2, high: 38.5, sigma: -1.6, note: 'Cold, near the luck band', tone: 'buy' as Call },
]

/** Per-game counting impact of the projection (3PM and PTS follow the makes). */
export const NAW_ROS_LINE = { threePmNow: 3.2, threePmRos: 3.6, ptsNow: 20.3, ptsRos: 21.9 }

/** PBP Stats shot-quality ledger (eFG% units). */
export const NAW_QUALITY = {
  lastSeason: '2025-26',
  thisSeason: '2026-27',
  xefg: [56.1, 56.3],
  efg: [56.4, 49.3],
  shotMaking: [0.3, -7.0],
  shotMakingSigma: -2.2,
  shotMakingRos: -1.6,
  /** FG% (not eFG%) split of the 45.9 → 39.7 drop. */
  fgLast: 45.9,
  fgNow: 39.7,
  dietOnlyFg: 45.6,
}

/** Zone diet and accuracy, 2025-26 vs 2026-27 (share of FGA, FG%). */
export const NAW_ZONES = [
  { zone: 'Rim', sub: '≤ 4 ft', share: [25.1, 22.8], fg: [62.0, 56.8], att: [300, 81] },
  { zone: 'Short mid', sub: '4–14 ft', share: [15.6, 13.5], fg: [40.1, 35.4], att: [187, 48] },
  { zone: 'Long mid', sub: '14 ft – arc', share: [6.6, 5.9], fg: [45.6, 47.6], att: [79, 21] },
  { zone: 'Corner 3', sub: '', share: [14.6, 18.6], fg: [48.0, 33.3], att: [175, 66] },
  { zone: 'Above-break 3', sub: '', share: [38.0, 39.2], fg: [36.8, 33.1], att: [454, 139] },
]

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
