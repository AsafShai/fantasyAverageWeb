import type { PlayerStint, Trade } from '../../../types/activity'
import { teamLookup } from '../../activity/teams'

export const CATEGORIES = ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS']

const totals = (PTS: number, REB: number, AST: number, STL: number, BLK: number, threes: number, FGM: number, FGA: number, FTM: number, FTA: number) =>
  ({ PTS, REB, AST, STL, BLK, '3PM': threes, FGM, FGA, FTM, FTA })

const stint = (fields: Partial<PlayerStint> & { z?: number; rank?: number }): PlayerStint => ({
  player_id: 0, name: '', team_id: 0, start: '2026-11-09', end: '2026-11-09', days: 1,
  games_played: 0, team_games: 0, totals: {}, exit: 'on_roster', exit_trade_id: null, picked_up_after: null,
  // Every category at his overall z, so a side's category z is easy to check by hand.
  value: fields.rank ? { rank: fields.rank, of: 300, z: fields.z ?? 0, cat_z: Object.fromEntries(CATEGORIES.map(c => [c, fields.z ?? 0])), cat_rank: {} } : null,
  ...fields,
})

/** A three for three trade: the first side moved all three on within days,
 * the second kept one, who then missed half his games. */
export const TRADE: Trade = {
  id: 'trade-1', date: '2026-11-09', accepted_at: null, released_for_trade: [], open_roster_spot: null,
  sides: [
    { team_id: 1, received: [
      stint({ player_id: 11, name: 'Alex Sarr', team_id: 1, end: '2026-11-10', games_played: 1, team_games: 1, totals: totals(4, 8, 0, 1, 1, 0, 2, 5, 0, 0), exit: 'traded', exit_trade_id: 'trade-2', rank: 154, z: -0.17 }),
      stint({ player_id: 12, name: 'Davion Mitchell', team_id: 1, end: '2026-11-13', games_played: 2, team_games: 2, totals: totals(41, 10, 25, 2, 1, 6, 12, 27, 11, 14), exit: 'traded', exit_trade_id: 'missing', rank: 19, z: 1 }),
      stint({ player_id: 13, name: 'Julius Randle', team_id: 1, end: '2026-11-19', games_played: 4, team_games: 4, totals: totals(89, 14, 15, 6, 1, 8, 32, 62, 17, 21), exit: 'traded', exit_trade_id: 'trade-2', rank: 48, z: 0.53 }),
    ] },
    { team_id: 2, received: [
      stint({ player_id: 21, name: 'Evan Mobley', team_id: 2, end: '2026-12-31', games_played: 12, team_games: 23, totals: totals(181, 94, 38, 7, 8, 16, 66, 129, 33, 61), rank: 165, z: -0.16 }),
      stint({ player_id: -1, name: 'Isaiah Jackson', team_id: 2, exit: 'released' }),
      stint({ player_id: 23, name: 'Jamal Shead', team_id: 2, end: '2026-11-13', games_played: 3, team_games: 3, totals: totals(28, 7, 22, 4, 0, 5, 8, 29, 7, 8), exit: 'released', picked_up_after: { team_id: 1, date: '2026-11-16', games_played: 0 }, rank: 137, z: -0.03 }),
    ] },
  ],
}

export const TRADES: Trade[] = [TRADE, { ...TRADE, id: 'trade-2', date: '2026-11-20' }]

export const TEAMS = teamLookup([
  { team_id: 1, name: 'Dorelit', abbrev: 'NUM1' },
  { team_id: 2, name: 'Trust the process', abbrev: 'HHT' },
])

export const INPUT = { trade: TRADE, trades: TRADES, teams: TEAMS, categories: CATEGORIES, seasonOver: false, overrides: {} }
