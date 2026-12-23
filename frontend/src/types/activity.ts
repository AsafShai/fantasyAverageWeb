// Mirrors backend/app/models/activity_models.py (GET /api/league/activity).

export type MoveKind = 'add' | 'drop' | 'waiver' | 'trade_drop' | 'trade'
export type StintExit = 'traded' | 'released' | 'on_roster' | 'season_end'

export interface ActivityTeam {
  team_id: number
  name: string
  abbrev: string
}

export interface ActivityPlayer {
  player_id: number
  name: string
}

export interface ActivityMove {
  id: string
  kind: MoveKind
  at: string
  team_id: number
  other_team_id: number | null
  trade_id: string | null
  added: ActivityPlayer[]
  dropped: ActivityPlayer[]
}

export interface PickedUpAfter {
  team_id: number
  date: string
  games_played: number
}

/** How a stint's per-game line ranks against the league over the same dates
 * (z-scores the way Player Rankings scores, top-300 reference pool). */
export interface StintValue {
  rank: number
  of: number
  z: number
  cat_z: Record<string, number>
  cat_rank: Record<string, number>
}

export interface PlayerStint {
  player_id: number
  name: string
  team_id: number
  start: string
  end: string
  days: number
  games_played: number
  team_games: number
  totals: Record<string, number>
  exit: StintExit
  exit_trade_id: string | null
  picked_up_after: PickedUpAfter | null
  value?: StintValue | null
}

export interface OpenRosterSpot {
  team_id: number
  added_on: string
  stint: PlayerStint
}

export interface TradeSide {
  team_id: number
  received: PlayerStint[]
}

export interface Trade {
  id: string
  date: string
  accepted_at: string | null
  sides: TradeSide[]
  released_for_trade: ActivityPlayer[]
  open_roster_spot: OpenRosterSpot | null
}

export interface ReleasedPlayer {
  player_id: number
  name: string
  released_by: number
  released_on: string
  games_before_release: number
  stint: PlayerStint
}

/** One free-agent add or waiver claim, and how he did for that team until it
 * traded or released him (or to date). */
export interface Pickup {
  player_id: number
  name: string
  kind: 'add' | 'waiver'
  team_id: number
  /** The last fantasy team he was on before this pickup. */
  from_team_id: number | null
  /** The fantasy team he is on now; null for a free agent. */
  now_team_id: number | null
  start: string
  end: string
  exit: StintExit
  games_played: number
  totals: Record<string, number>
  /** Per-game place and z-score among all players over the same dates. */
  rank: number | null
  z: number | null
}

export interface PendingTradeSide {
  team_id: number
  received: ActivityPlayer[]
}

/** A trade both teams accepted that is waiting out the league's review period. */
export interface PendingTrade {
  id: string
  proposed_by: number | null
  proposed_at: string | null
  accepted_at: string | null
  processes_at: string | null
  sides: PendingTradeSide[]
  approvals: number
  vetoes: number
}

export interface LeagueActivity {
  season_id: number
  season_over: boolean
  latest_date: string | null
  categories: string[]
  teams: ActivityTeam[]
  moves: ActivityMove[]
  trades: Trade[]
  released: ReleasedPlayer[]
  pending_trades?: PendingTrade[]
  /** Open stints of players held since a free-agent or waiver pickup. */
  current_pickups?: PlayerStint[]
  /** Every pickup this season, oldest first per player. */
  pickups?: Pickup[]
  last_updated: string
}

export interface LatestMoves {
  teams: ActivityTeam[]
  moves: ActivityMove[]
}

// GET /api/league/players/{id}/history

export type PlayerMoveKind = 'draft' | 'add' | 'waiver' | 'drop' | 'trade'

export interface TeamPlayers {
  team_id: number
  players: ActivityPlayer[]
}

export interface PlayerHistoryMove {
  id: string
  kind: PlayerMoveKind
  at: string
  /** Team that got him (draft, add, waiver, trade) or released him (drop). */
  team_id: number
  /** Trade: the team that sent him. */
  from_team_id: number | null
  pick: number | null
  round: number | null
  /** add/waiver: dropped for him. drop: added in his place. */
  swapped: ActivityPlayer[]
  in_trade: boolean
  trade_sides: TeamPlayers[]
  trade_drops: TeamPlayers[]
}

export interface PlayerHistoryStint {
  team_id: number
  start: string
  end: string | null
}

export interface StintRoleLine {
  gp: number
  totals: Record<string, number>
  /** Mean of his per-game USG% over these games. */
  usg?: number | null
  /** Number of games with a known USG%. */
  usage_games?: number
  /** Per-game z against the league over the stretch's dates, as Player Rankings scores it. */
  z?: number | null
}

export interface PlayerStintStats {
  team_id: number
  start: string
  end: string
  current: boolean
  games_played: number
  totals: Record<string, number>
  started: StintRoleLine
  bench: StintRoleLine
  ir?: StintRoleLine | null
  unsplit_games: number
  usg?: number | null
  usage_games?: number
  z?: number | null
}

export interface PlayerLeagueHistory {
  season_id: number
  player_id: number
  teams: ActivityTeam[]
  moves: PlayerHistoryMove[]
  stints: PlayerHistoryStint[]
  categories?: string[]
  stint_stats?: PlayerStintStats[]
  stint_stats_ready?: boolean
  last_updated: string
}
