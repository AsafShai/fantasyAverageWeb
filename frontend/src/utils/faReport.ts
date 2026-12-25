import type { CategoryWeights } from './categoryWeights'
import type { ActivityMove, ActivityTeam, LeagueActivity, PlayerStint } from '../types/activity'
import type { DraftPick, Player } from '../types/api'
import { buildSeasonValueRankByName, REPORT_MIN_GP } from './draftReport'
import { normalizePlayerName } from './playerName'

/** Undrafted FA report only lists players ranked this high or better (full-pool season rank). */
export const FA_REPORT_MAX_SEASON_RANK = 200

export interface LastFaPickup {
  at: string
  team_id: number
  team_name: string
  kind: 'add' | 'waiver'
}

/** The current holder's stretch since picking him up, valued per game against
 * the league over the same dates. */
export interface SincePickup {
  start: string
  gp: number
  totalZ: number | null
  rank: number | null
  of: number | null
}

export interface FaReportRow {
  player_id: number | null
  player_name: string
  pro_team: string
  fantasy_status: Player['status']
  fantasy_team_id: number
  fantasy_team_name: string | null
  gp: number
  totalZ: number | null
  valueRank: number | null
  lastFaPickup: LastFaPickup | null
  sincePickup: SincePickup | null
  /** Rostered, but traded after the last pickup, so there is no since-pickup line yet. */
  tradedSincePickup: boolean
}

export const FA_REPORT_STATUS_ON_TEAM = 'Still on team'
export const FA_REPORT_STATUS_FREE_AGENT = 'Free Agent'
export const FA_REPORT_STATUS_WAIVERS = 'Waivers'

export function faReportCurrentStatus(row: FaReportRow) {
  if (row.fantasy_status === 'WAIVERS') return FA_REPORT_STATUS_WAIVERS
  return row.fantasy_status === 'ONTEAM' && row.fantasy_team_id !== 0
    ? FA_REPORT_STATUS_ON_TEAM
    : FA_REPORT_STATUS_FREE_AGENT
}

export function buildDraftedNameKeys(picks: DraftPick[]): Set<string> {
  return new Set(picks.map(p => normalizePlayerName(p.player_name)))
}

/** Most recent add or waiver claim per player (free-agent acquisitions). */
export function buildLastFaPickupByPlayerId(
  moves: ActivityMove[],
  teams: ActivityTeam[],
): Map<number, LastFaPickup> {
  const teamName = new Map(teams.map(t => [t.team_id, t.name]))
  const sorted = [...moves].sort((a, b) => a.at.localeCompare(b.at))
  const last = new Map<number, LastFaPickup>()
  for (const move of sorted) {
    if (move.kind !== 'add' && move.kind !== 'waiver') continue
    const team_name = teamName.get(move.team_id) ?? `Team ${move.team_id}`
    for (const added of move.added) {
      last.set(added.player_id, {
        at: move.at,
        team_id: move.team_id,
        team_name,
        kind: move.kind,
      })
    }
  }
  return last
}

/** Current pickup stints by player id. */
export function buildSincePickupByPlayerId(stints: PlayerStint[] = []): Map<number, PlayerStint> {
  return new Map(stints.map(s => [s.player_id, s]))
}

/** Latest trade time per player. */
function buildLastTradeByPlayerId(moves: ActivityMove[]): Map<number, string> {
  const last = new Map<number, string>()
  for (const move of moves) {
    if (move.kind !== 'trade') continue
    for (const p of [...move.added, ...move.dropped]) {
      const seen = last.get(p.player_id)
      if (!seen || move.at > seen) last.set(p.player_id, move.at)
    }
  }
  return last
}

function sincePickupFor(stint: PlayerStint | undefined, teamId: number): SincePickup | null {
  if (!stint || stint.team_id !== teamId) return null
  return {
    start: stint.start,
    gp: stint.games_played,
    totalZ: stint.value?.z ?? null,
    rank: stint.value?.rank ?? null,
    of: stint.value?.of ?? null,
  }
}

export function buildFaReportRows(
  draftPicks: DraftPick[],
  allPlayers: Player[],
  activity: LeagueActivity | undefined,
  calcMode: 'totals' | 'per_game',
  weights?: CategoryWeights,
): FaReportRow[] {
  const drafted = buildDraftedNameKeys(draftPicks)
  // Season rank vs full league pool (min 1 GP for z-score pool); row visibility still requires REPORT_MIN_GP.
  const valueByName = buildSeasonValueRankByName(allPlayers, calcMode, 0, weights)
  const lastFa = activity
    ? buildLastFaPickupByPlayerId(activity.moves, activity.teams)
    : new Map<number, LastFaPickup>()
  const sincePickup = buildSincePickupByPlayerId(activity?.current_pickups)
  const lastTrade = buildLastTradeByPlayerId(activity?.moves ?? [])

  const rows: FaReportRow[] = []
  for (const player of allPlayers) {
    const key = normalizePlayerName(player.player_name)
    if (drafted.has(key)) continue
    if (player.stats.gp < REPORT_MIN_GP) continue
    const value = valueByName.get(key)
    const rank = value?.valueRank ?? null
    if (rank === null || rank > FA_REPORT_MAX_SEASON_RANK) continue
    const pid = player.player_id ?? null
    const pickup = pid != null ? lastFa.get(pid) ?? null : null
    const since = pid != null && player.status === 'ONTEAM' ? sincePickupFor(sincePickup.get(pid), player.team_id) : null
    const traded = pid != null ? lastTrade.get(pid) : undefined
    rows.push({
      player_id: pid,
      player_name: player.player_name,
      pro_team: player.pro_team,
      fantasy_status: player.status,
      fantasy_team_id: player.team_id,
      fantasy_team_name: player.fantasy_team_name ?? null,
      gp: player.stats.gp,
      totalZ: value?.totalZ ?? null,
      valueRank: rank,
      lastFaPickup: pickup,
      sincePickup: since,
      tradedSincePickup: !since && player.status === 'ONTEAM' && pickup != null && traded != null && traded > pickup.at,
    })
  }

  return rows.sort((a, b) => {
    const ar = a.valueRank ?? Number.MAX_SAFE_INTEGER
    const br = b.valueRank ?? Number.MAX_SAFE_INTEGER
    if (ar !== br) return ar - br
    return a.player_name.localeCompare(b.player_name)
  })
}

export function formatFaPickupDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}
