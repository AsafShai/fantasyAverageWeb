import type { NightlyRun, RankingStats, SurpriseRow, TeamRankChange } from '../types/api'
import { markLevel } from '../components/boomOrBust/marks'
import { driverColumns } from '../components/share/boomOrBustMessage'
import type { ActivityMove, ActivityTeam } from '../types/activity'
import type { SlatePlayerValue } from '../types/boxScore'
import { signedZ } from '../components/boxScores/linesOfTheNightFormat'
import { formatAsOf, formatPoints } from '../components/share/shareCardFormat'
import { orderCategories } from './statOrder'
import { compareAverages } from '../components/fantasyNight/fantasyNight'

/** Lines of the night and free agents on the poster. The box-score page shows five. */
export const RECAP_LINES = 3
/** Boom and bust rows on the poster. The page's own share card uses the same cap. */
export const RECAP_SURPRISE_ROWS = 5
/** The poster's own bar, either way: a round 2, a little under the page's
 * default sliders, so a quiet night still has names on it. */
export const RECAP_SURPRISE_BAR = { good: 2, bad: 2 }

export interface RecapStat {
  label: string
  value: string
  /** A stat that drove the surprise, marked as the Boom or Bust page marks
   * it: 'good' above his norm, 'bad' below, deeper by level (1 to 3). */
  mark?: { sign: 'good' | 'bad'; level: 1 | 2 | 3 }
}

export interface RecapStarter {
  id: string
  name: string
  z: number
}

export interface RecapTeam {
  /** Fantasy team abbreviation, the key the slate uses. */
  teamId: string
  name: string
  /** Mean game Z of the players who started. */
  averageZ: number
  /** Starters that night, highest Z first. */
  starters: RecapStarter[]
  /** The average again, a category at a time: the starters' mean Z in each. */
  categories: RecapStat[]
}

export interface RecapMove {
  teamId: number
  name: string
  totalDelta: number
  rankDelta: number | null
  /** Roto points gained or lost in each category the move reports. */
  categories: { category: string; delta: number }[]
}

export interface RecapPlayer {
  id: string
  name: string
  nbaTeam: string
  opponent: string
  home: boolean
  fantasyTeam: string | null
  fantasyTeamName: string | null
  /** Fantasy lineup that night. Null for a free agent or an unknown slot. */
  lineup: 'started' | 'bench' | 'ir' | null
  /** Box line without turnovers, which the league does not score. Every
   * column is present, including zeros. */
  stats: RecapStat[]
  z: number
}

/** A player a fantasy team picked up from free agency (or off waivers) on the
 * day of the game or the day before, started that night, and who came out
 * above zero. */
export interface RecapPickup extends RecapPlayer {
  /** The day he was picked up, in the league's US date: "Dec 1". */
  addedOn: string
  /** Picked up on the day of the game itself, not the day before. */
  sameDay: boolean
}

export interface RecapSurprise {
  id: number
  name: string
  opponent: string
  home: boolean
  fantasyTeam: string | null
  fantasyTeamName: string | null
  /** Fantasy lineup that night. Null for a free agent or an unknown slot. */
  lineup: 'started' | 'bench' | 'ir' | null
  /** Full surprise line: minutes, shooting, and every counting stat. */
  stats: RecapStat[]
  score: number
}

/** A player past the bar who did not make the poster's rows: named in the short list under them. */
export interface RecapSurpriseMore {
  id: number
  name: string
  score: number
}

export interface RecapSurpriseSide {
  shown: RecapSurprise[]
  /** Everyone past the bar after the rows shown, in the same order. */
  more: RecapSurpriseMore[]
  /** How many cleared the default bar, before the poster cap. */
  total: number
  threshold: number
}

export interface DailyRecap {
  best: RecapTeam | null
  worst: RecapTeam | null
  /** Every team tied for the night's largest gain. Empty when nobody gained. */
  rise: RecapMove[]
  /** Every team tied for the night's largest loss. Empty when nobody lost. */
  fall: RecapMove[]
  lines: RecapPlayer[]
  freeAgents: RecapPlayer[]
  started: RecapPlayer | null
  benched: RecapPlayer | null
  /** The best pickup of the night, when someone picked up in time started and helped. */
  pickup: RecapPickup | null
  boom: RecapSurpriseSide
  bust: RecapSurpriseSide
}

/** Highest and lowest mean game Z among teams that started at least one player. */
/** The starters' mean Z in each category, in the app's category order. */
function teamCategoryZ(lines: SlatePlayerValue[]): RecapStat[] {
  const names = orderCategories([...new Set(lines.flatMap(line => Object.keys(line.categoryZ ?? {})))])
  return names.flatMap(category => {
    const scores = lines.flatMap(line => (line.categoryZ?.[category] == null ? [] : [line.categoryZ[category]]))
    return scores.length === 0 ? [] : [{ label: category, value: signedZ(scores.reduce((sum, z) => sum + z, 0) / scores.length) }]
  })
}

export function pickNightTeams(players: SlatePlayerValue[]): { best: RecapTeam | null; worst: RecapTeam | null } {
  const groups = new Map<string, RecapTeam>()
  const lines = new Map<string, SlatePlayerValue[]>()
  for (const player of players) {
    if (player.started !== true || !player.fantasy_team) continue
    lines.set(player.fantasy_team, [...(lines.get(player.fantasy_team) ?? []), player])
    const existing = groups.get(player.fantasy_team)
    const starter: RecapStarter = { id: player.player_id, name: player.name, z: player.z }
    if (existing) {
      existing.starters.push(starter)
    } else {
      groups.set(player.fantasy_team, {
        teamId: player.fantasy_team,
        name: player.fantasy_team_name || player.fantasy_team,
        averageZ: 0,
        starters: [starter],
        categories: [],
      })
    }
  }
  const teams = [...groups.values()].map(team => {
    const starters = [...team.starters].sort((a, b) => b.z - a.z || a.name.localeCompare(b.name))
    const averageZ = starters.reduce((sum, starter) => sum + starter.z, 0) / starters.length
    return { ...team, starters, averageZ, categories: teamCategoryZ(lines.get(team.teamId) ?? []) }
  })
  if (teams.length === 0) return { best: null, worst: null }
  // The Fantasy Night page's order: an exact tie goes to the team that started more players.
  teams.sort((a, b) => compareAverages(a.averageZ, b.averageZ) || b.starters.length - a.starters.length || a.name.localeCompare(b.name))
  return {
    best: teams[0],
    worst: teams.length > 1 ? teams[teams.length - 1] : null,
  }
}

/** Largest gain and largest loss in season total points. A zero is neither.
 * Teams tied on the points share the block: all of them are returned, the
 * one that moved more places first, then by name. */
export function pickMoves(teams: TeamRankChange[], categories: string[] = []): { rise: RecapMove[]; fall: RecapMove[] } {
  const gain = teams.filter(team => (team.total_delta ?? 0) > 0)
  const loss = teams.filter(team => (team.total_delta ?? 0) < 0)
  const byMove = (dir: 'rise' | 'fall') => (a: TeamRankChange, b: TeamRankChange) => {
    const delta = a.total_delta! - b.total_delta!
    if (delta !== 0) return dir === 'rise' ? -delta : delta
    const places = (a.rank_delta ?? 0) - (b.rank_delta ?? 0)
    if (places !== 0) return dir === 'rise' ? -places : places
    return a.team_name.localeCompare(b.team_name)
  }
  const asMove = (team: TeamRankChange): RecapMove => ({
    teamId: team.team_id,
    name: team.team_name,
    totalDelta: team.total_delta!,
    rankDelta: team.rank_delta,
    categories: (categories.length ? orderCategories(categories) : orderCategories(Object.keys(team.categories)))
      .filter(category => team.categories[category] != null)
      .map(category => ({ category, delta: team.categories[category] })),
  })
  gain.sort(byMove('rise'))
  loss.sort(byMove('fall'))
  const tied = (sorted: TeamRankChange[]) => sorted.filter(team => team.total_delta === sorted[0].total_delta).map(asMove)
  return { rise: tied(gain), fall: tied(loss) }
}

function minutesOf(player: SlatePlayerValue): number {
  const minutes = player.stats?.MIN
  if (typeof minutes === 'number') return minutes
  const head = Number.parseFloat(player.min)
  return Number.isFinite(head) ? head : 0
}

function played(player: SlatePlayerValue): boolean {
  return minutesOf(player) > 0
}

/** started false and not IR is a bench spot, matching the box-score mark.
 * A null `started` is an unknown slot and stays out. */
function lineup(player: SlatePlayerValue): 'started' | 'bench' | 'ir' | null {
  if (!player.fantasy_team) return null
  if (player.started == null) return null
  if (player.started) return 'started'
  if (player.lineup_slot === 'IR') return 'ir'
  return 'bench'
}

function boxStats(player: SlatePlayerValue): RecapStat[] {
  const cell = (value: string | undefined, fallback: string) => (value == null || value === '' ? fallback : value)
  return [
    { label: 'MIN', value: cell(player.min, '0') },
    { label: 'FG', value: cell(player.fg, '0-0') },
    { label: '3PT', value: cell(player.fg3, '0-0') },
    { label: 'FT', value: cell(player.ft, '0-0') },
    { label: 'REB', value: cell(player.reb, '0') },
    { label: 'AST', value: cell(player.ast, '0') },
    { label: 'STL', value: cell(player.stl, '0') },
    { label: 'BLK', value: cell(player.blk, '0') },
    { label: 'PTS', value: cell(player.pts, '0') },
  ]
}

function asPlayer(player: SlatePlayerValue): RecapPlayer {
  return {
    id: player.player_id,
    name: player.name,
    nbaTeam: player.team_abbr,
    opponent: player.opponent_abbr,
    home: player.is_home,
    fantasyTeam: player.fantasy_team,
    fantasyTeamName: player.fantasy_team_name,
    lineup: lineup(player),
    stats: boxStats(player),
    z: player.z,
  }
}

/** Highest Z first, same order Lines of the Night uses. */
export function pickLines(players: SlatePlayerValue[]): { lines: RecapPlayer[]; freeAgents: RecapPlayer[] } {
  const byZ = [...players].sort((a, b) => b.z - a.z || a.name.localeCompare(b.name))
  return {
    lines: byZ.slice(0, RECAP_LINES).map(asPlayer),
    freeAgents: byZ.filter(player => player.fantasy_team == null).slice(0, RECAP_LINES).map(asPlayer),
  }
}

/** Worst Z among players who started and played, and best Z among those who
 * were benched and played. */
export function pickStartBench(players: SlatePlayerValue[]): { started: RecapPlayer | null; benched: RecapPlayer | null } {
  const starters = players.filter(player => played(player) && lineup(player) === 'started')
  const bench = players.filter(player => played(player) && lineup(player) === 'bench')
  starters.sort((a, b) => a.z - b.z || a.name.localeCompare(b.name))
  bench.sort((a, b) => b.z - a.z || a.name.localeCompare(b.name))
  return {
    started: starters[0] ? asPlayer(starters[0]) : null,
    benched: bench[0] ? asPlayer(bench[0]) : null,
  }
}

function num(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

function shot(made: number, attempts: number): string {
  return `${num(made)}-${num(attempts)}`
}

/** The line with the stats that drove the surprise marked, on the same
 * columns and at the same steps as the Boom or Bust page. Minutes are never
 * marked: they are the setting, not a result. */
function surpriseStats(row: SurpriseRow): RecapStat[] {
  const drivers = driverColumns(row)
  const stat = (label: string, value: string, column: string): RecapStat => {
    const driver = drivers.get(column)
    return driver ? { label, value, mark: { sign: driver.sign, level: markLevel(driver.sign, driver.z) } } : { label, value }
  }
  return [
    { label: 'MIN', value: num(row.minutes) },
    stat('FG', shot(row.fgm, row.fga), 'fg'),
    stat('FT', shot(row.ftm, row.fta), 'ft'),
    stat('3PM', num(row.fg3m), 'fg3m'),
    stat('REB', num(row.reb), 'reb'),
    stat('AST', num(row.ast), 'ast'),
    stat('STL', num(row.stl), 'stl'),
    stat('BLK', num(row.blk), 'blk'),
    stat('PTS', num(row.pts), 'pts'),
  ]
}

function surpriseLineup(row: SurpriseRow): 'started' | 'bench' | 'ir' | null {
  if (row.fantasy_team == null || row.started == null) return null
  if (row.started) return 'started'
  if (row.lineup_slot === 'IR') return 'ir'
  return 'bench'
}

function asSurprise(row: SurpriseRow): RecapSurprise {
  return {
    id: row.player_id,
    name: row.player_name,
    opponent: row.opponent_abbr,
    home: row.is_home,
    fantasyTeam: row.fantasy_team,
    fantasyTeamName: row.fantasy_team_name ?? null,
    lineup: surpriseLineup(row),
    stats: surpriseStats(row),
    score: row.score,
  }
}

function asMore(row: SurpriseRow): RecapSurpriseMore {
  return { id: row.player_id, name: row.player_name, score: row.score }
}

/** Everyone past the bars. Rows arrive best-first and worst-first. The first
 * RECAP_SURPRISE_ROWS get a full row; the rest are kept by name and score. */
export function pickSurprises(
  good: SurpriseRow[],
  bad: SurpriseRow[],
  thresholds: { good: number; bad: number },
): { boom: RecapSurpriseSide; bust: RecapSurpriseSide } {
  const booms = good.filter(row => row.score >= thresholds.good)
  const busts = bad.filter(row => row.score <= -thresholds.bad)
  return {
    boom: { shown: booms.slice(0, RECAP_SURPRISE_ROWS).map(asSurprise), more: booms.slice(RECAP_SURPRISE_ROWS).map(asMore), total: booms.length, threshold: thresholds.good },
    bust: { shown: busts.slice(0, RECAP_SURPRISE_ROWS).map(asSurprise), more: busts.slice(RECAP_SURPRISE_ROWS).map(asMore), total: busts.length, threshold: thresholds.bad },
  }
}

/** The US (Eastern) date of a moment: the league's day, the one a night is named by. */
function leagueDay(at: string): string | null {
  const when = new Date(at)
  if (Number.isNaN(when.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(when)
}

function dayBefore(night: string): string {
  const day = new Date(`${night}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() - 1)
  return day.toISOString().slice(0, 10)
}

function shortDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** The best pickup of the night. A player qualifies when
 *  1. a fantasy team added him from free agency or off waivers on the day of
 *     the game or the day before (a trade is not a pickup),
 *  2. he played that night while on that team (started or not: the lineup
 *     light on the block says which),
 *  3. his night Z is above zero.
 * The highest Z among them wins; null when nobody qualifies. */
export function pickPickup(
  players: SlatePlayerValue[], moves: ActivityMove[], teams: ActivityTeam[], night: string | null,
): { pickup: RecapPickup | null } {
  if (!night) return { pickup: null }
  const days = new Set([night, dayBefore(night)])
  const abbrev = new Map(teams.map(team => [team.team_id, team.abbrev]))
  // The latest add of each player inside the two days: "player id" -> who and when.
  const added = new Map<string, { team: string | undefined; day: string; at: string }>()
  for (const move of moves) {
    if (move.kind !== 'add' && move.kind !== 'waiver') continue
    const day = leagueDay(move.at)
    if (!day || !days.has(day)) continue
    for (const player of move.added) {
      const id = String(player.player_id)
      const seen = added.get(id)
      if (!seen || move.at > seen.at) added.set(id, { team: abbrev.get(move.team_id), day, at: move.at })
    }
  }
  const best = players
    .filter(player => {
      const add = added.get(String(player.player_id))
      return add != null && add.team != null && add.team === player.fantasy_team
        && played(player) && player.z > 0
    })
    .sort((a, b) => b.z - a.z || a.name.localeCompare(b.name))[0]
  if (!best) return { pickup: null }
  const add = added.get(String(best.player_id))!
  return { pickup: { ...asPlayer(best), addedOn: shortDay(add.day), sameDay: add.day === night } }
}

/** A night the nightly job sealed because the scoreboard had no games. */
export function isOffNight(status: string | null | undefined): boolean {
  return status === 'no_games'
}

/** "Tue, Dec 9": an NBA night (a US date) by its own calendar day. */
export function recapNightName(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

export interface RecapNotice {
  /** Which night the recap is about, shown before anything is sent. */
  headline: string
  /** Why it is not the newest night, while that one is not ready yet. */
  detail: string | null
}

/** What the Share menu says about the recap's night. `night` is the newest
 * night the backend calls finished; `newest` the newest night it has at all. */
export function recapNightNotice(input: {
  resolving: boolean
  night: NightlyRun | null
  newest: NightlyRun | null
}): RecapNotice {
  if (input.resolving) return { headline: 'Checking which night is ready…', detail: null }
  if (!input.night) return { headline: 'No finished night yet', detail: null }
  const name = recapNightName(input.night.game_date)
  const headline = isOffNight(input.night.status) ? `Night of ${name} · no NBA games` : `Night of ${name}`
  const newer = input.newest && input.newest.game_date > input.night.game_date ? input.newest : null
  return {
    headline,
    detail: newer
      ? `${recapNightName(newer.game_date)} not ready yet`
      : null,
  }
}

export function buildDailyRecap(input: {
  rankings: RankingStats[]
  categories: string[]
  moves: TeamRankChange[]
  players: SlatePlayerValue[]
  good: SurpriseRow[]
  bad: SurpriseRow[]
  thresholds: { good: number; bad: number }
  /** The league's adds and teams, and the night they are read against. Left
   * out (or not loaded yet), the poster simply has no pickup block. */
  activity?: { moves: ActivityMove[]; teams: ActivityTeam[] } | null
  night?: string | null
}): DailyRecap {
  return {
    ...pickNightTeams(input.players),
    ...pickMoves(input.moves, input.categories),
    ...pickLines(input.players),
    ...pickStartBench(input.players),
    ...pickPickup(input.players, input.activity?.moves ?? [], input.activity?.teams ?? [], input.night ?? null),
    ...pickSurprises(input.good, input.bad, input.thresholds),
  }
}

/** Header date from the standings range. When the player night is a different
 * day, `linesNote` carries it so the poster does not pretend they are one. */
export function recapNightLabel(
  actualStart?: string | null,
  actualEnd?: string | null,
  surpriseDate?: string | null,
): { headline: string; linesNote: string | null } {
  const standings = actualStart && actualEnd && actualStart !== actualEnd
    ? `${formatAsOf(actualStart)} – ${formatAsOf(actualEnd)}`
    : actualStart
      ? formatAsOf(actualStart)
      : actualEnd
        ? formatAsOf(actualEnd)
        : null
  const lines = surpriseDate ? formatAsOf(surpriseDate) : null
  return {
    headline: standings ?? lines ?? 'Last night',
    linesNote: lines && standings && lines !== standings ? lines : null,
  }
}

/** Small line under the date: how many NBA games the night had, and how many
 * fantasy teams played when some sat the night out. Those teams are left out
 * of the night's ranking, so the line says who the points are shared among. */
export function recapNightNote(
  games?: number | null,
  teamsPlayed?: number | null,
  leagueTeams?: number | null,
): { note: string | null; teamsLeftOut: boolean } {
  const parts: string[] = []
  if (games != null && games > 0) parts.push(`${games} ${games === 1 ? 'game' : 'games'}`)
  const teamsLeftOut = teamsPlayed != null && leagueTeams != null && teamsPlayed > 0 && teamsPlayed < leagueTeams
  if (teamsLeftOut) parts.push(`${teamsPlayed} of ${leagueTeams} fantasy teams played`)
  return { note: parts.length ? parts.join(' · ') : null, teamsLeftOut }
}

export function signedPoints(value: number): string {
  const body = formatPoints(Math.abs(value))
  if (value > 0) return `+${body}`
  if (value < 0) return `−${body}`
  return body
}

/** "up 2 places" / "down 1 place" / "same place". */
export function placesMoved(delta: number | null): string {
  if (delta == null) return ''
  if (delta === 0) return 'same place'
  const places = Math.abs(delta) === 1 ? 'place' : 'places'
  return delta > 0 ? `up ${delta} ${places}` : `down ${Math.abs(delta)} ${places}`
}

export function dailyRecapMessage(headline: string, best: RecapTeam | null, url: string, offNight = false): string {
  const night = offNight
    ? 'No NBA games'
    : best ? `Best night: *${best.name}* (${signedZ(best.averageZ)})` : 'Best night: —'
  return [`*Fantasy Daily Recap* · ${headline}`, night, `🔗 ${url}`].join('\n')
}
