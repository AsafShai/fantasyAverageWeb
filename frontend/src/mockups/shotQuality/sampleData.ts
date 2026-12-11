// STATIC SAMPLE DATA for the shot-quality mockups. Nothing here comes from the API.
//
// Shooting rows: real player totals for the Atlanta Hawks (2026-27 regular season as
// of Dec 4, 2026). Descriptive only, no projection:
//   Baseline   the site's Baseline, unchanged: made ÷ attempted over the prior seasons in
//              our box scores (fs_player_games). Two choices, as on the board today:
//              prior 2 seasons (2024-25 + 2025-26) or last season only (2025-26).
//   luck test  σ = (season % − baseline) / √(baseline·(1 − baseline) / attempts)
// Shot-making and the change in expected eFG% come from ESPN play-by-play shots (pooled
// 2025-26 + 2026-27 area-and-distance model). Fantasy owners are made up. The player page
// sample (the Shooting tab's full response) is in sampleBreakdown.ts.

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

// ── Player page header: Nickeil Alexander-Walker ──────────────────────────────

export const NAW = {
  name: 'Nickeil Alexander-Walker',
  jersey: '9',
  team: 'Atlanta Hawks',
  abbr: 'ATL',
  position: 'Guard',
  gp: 21,
}

/** The board's Baseline choice, same two options and labels as Trends today. */
export const BASELINE_CHOICES = ['Prior 2 seasons', 'Last season only'] as const
