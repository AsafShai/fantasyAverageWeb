import { weightsParam, type CategoryWeights } from '../../utils/categoryWeights'
import type { NbaPlayerBio, NbaPlayerStatsResponse, Player, PlayerGameLogGame, PlayerStats } from '../../types/api'
import {
  categoryZAgainstPool,
  computePlayerRankings,
  getPlayerRankSummary,
  getRawValue,
  partitionByDataAvailability,
  type PlayerRankSummary,
  type RankingCategory,
} from '../../utils/playerRankings'
import { orderCategories } from '../../utils/statOrder'

/** Longest window first: the season, then 30, 15 and 7 days. */
export const DOSSIER_PERIODS = ['season', 'last_30', 'last_15', 'last_7'] as const
export type DossierPeriodKey = (typeof DOSSIER_PERIODS)[number]

const PERIOD_LABEL: Record<DossierPeriodKey, string> = {
  season: 'Season',
  last_7: 'Last 7',
  last_15: 'Last 15',
  last_30: 'Last 30',
}

const AVG_FIELD: Partial<Record<string, keyof PlayerStats>> = {
  'FG%': 'fg_percentage',
  'FT%': 'ft_percentage',
  '3PM': 'three_pm',
  REB: 'reb',
  AST: 'ast',
  STL: 'stl',
  BLK: 'blk',
  PTS: 'pts',
}

export interface DossierPeriodHeader {
  key: DossierPeriodKey
  label: string
  rank: number | null
  poolSize: number | null
  totalZ: number | null
  /** Games he played in the window. Null when the window has no line. */
  gp: number | null
}

export interface DossierWindowCell {
  value: string
  /** Category z-score for this window. Positive is good. */
  z: number | null
  /** FG% and FT%: per-game makes/attempts for the window, e.g. "8.0/16.0". */
  detail?: string | null
}

export interface DossierWindowRow {
  cat: string
  cells: DossierWindowCell[]
}

export interface DossierGamePoint {
  date: string
  z: number
  /** The game's day, short: "Nov 28". */
  label: string
  /** "@BOS" away, "vs BOS" at home. Empty when the opponent is unknown. */
  matchup: string
  /** Abbreviation of the fantasy team that held him that night. Null: a free agent, or the night's rosters are unknown. */
  owner: string | null
  /** Where his fantasy team had him that night: in its lineup, on its bench or
   * on its injured list. Null when no team held him or the lineup is unknown. */
  lineup: 'started' | 'bench' | 'ir' | null
}

/** One stat over the season as a moving average, oldest first. */
export interface DossierTrend {
  /** "PTS", "FG%", "MIN", "USG". */
  cat: string
  /** His average over the TREND_GAMES games ending at each game (fewer in his
   * first games), in the stat's own units (a percentage runs 0-100). */
  values: number[]
  /** His season average, as text ("30.9", "53.6%"). */
  recent: string
  /** The same average as a number, in the units of `values`. */
  level: number
  /** The league's average for the stat, the chart's baseline. Null when unknown. */
  league: number | null
  /** level minus league (percentage points for a percentage). */
  delta: number | null
  /** A percentage: values run 0-100 and read with a % sign. */
  percent: boolean
  /** The stat's season z against the pool, for the color of the big number. Null for minutes and usage. */
  z: number | null
}

export interface PlayerDossier {
  playerId: string
  name: string
  nameLead: string
  nameTail: string
  teamLine: string
  /** Jersey number without the hash. Empty when unknown. */
  jersey: string
  photoUrl: string | null
  rosterLabel: string
  heroRank: string
  heroRankSub: string
  /** "of 412", or "Outside 412" when he is not ranked. Empty with no pool. */
  heroPool: string
  /** His rank at each position he plays: "#2 PG". */
  positionRanks: string[]
  heroZ: string
  /** The season z as a number, for its color. Null when he has none. */
  heroZValue: number | null
  heroGp: string
  heroMpg: string
  periods: DossierPeriodHeader[]
  windowCats: string[]
  windows: DossierWindowRow[]
  games: DossierGamePoint[]
  /** The league's categories, then his minutes and usage, as moving averages over the season. */
  trends: DossierTrend[]
  /** How many games the trends cover, and their first to last day ("Oct 22 – Dec 1"). */
  seasonGames: number
  seasonRange: string
  /** The fantasy team that held him at each game of the season, oldest first (abbreviation, or null). */
  owners: (string | null)[]
  /** Every fantasy team that held him this season, in the order he reached them. */
  ownerTeams: { abbr: string; name: string }[]
  /** First to last day of the charted games: "Nov 2 – Dec 1". Empty with no games. */
  gamesRange: string
  /** Day of his latest charted game: "Dec 1". Empty with no games. */
  asOf: string
  /** The category weights behind every rank and total z. Undefined: even. */
  weights?: CategoryWeights
}

export interface PeriodBundle {
  key: DossierPeriodKey
  stats: NbaPlayerStatsResponse | null
  players: Player[] | null
  categories: string[] | null
  reverseCategories: string[] | null
}

export interface BuildPlayerDossierInput {
  playerId: string
  bio: NbaPlayerBio | null
  fantasy: Player | null
  periods: PeriodBundle[]
  games: PlayerGameLogGame[] | null
  /** The category weights behind every rank and total z. Undefined: even. */
  weights?: CategoryWeights
}

/** League scoring cats with turnovers left out — the windows columns. */
export function windowCategories(categories: string[] | null | undefined): string[] {
  const source = categories?.length ? categories : ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS']
  return orderCategories(source.filter((cat) => cat !== 'TO'))
}

export function formatDossierStat(cat: string, value: number | null): string {
  if (value == null || Number.isNaN(value)) return '—'
  if (cat.includes('%')) {
    const pct = Math.abs(value) <= 1.5 ? value * 100 : value
    return `${pct.toFixed(1)}%`
  }
  return value.toFixed(1)
}

export function signedDossierZ(z: number, digits = 2): string {
  const text = z.toFixed(digits)
  if (z > 0) return `+${text}`
  return text.replace('-', '−')
}

function periodAverage(stats: PlayerStats | undefined, cat: string): number | null {
  if (!stats || stats.gp <= 0) return null
  const generic = stats.stats?.[cat]
  if (generic !== undefined && Number.isFinite(generic)) return generic
  const key = AVG_FIELD[cat]
  if (!key) return null
  const value = stats[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Per-game makes and attempts behind a percentage cell. */
const MADE_ATT_FIELD: Record<string, [keyof PlayerStats, keyof PlayerStats]> = {
  'FG%': ['fgm', 'fga'],
  'FT%': ['ftm', 'fta'],
}

export function madeAttDetail(stats: PlayerStats | undefined, cat: string): string | null {
  const fields = MADE_ATT_FIELD[cat]
  if (!fields || !stats || stats.gp <= 0) return null
  const [made, att] = fields.map((key) => stats[key])
  if (typeof made !== 'number' || typeof att !== 'number' || !Number.isFinite(made) || !Number.isFinite(att)) return null
  return `${made.toFixed(1)}/${att.toFixed(1)}`
}

/** "Jr.", "III": a suffix belongs to the surname, it is not one. */
const NAME_SUFFIX = /^(jr|sr|ii|iii|iv|v)\.?$/i

export function splitName(name: string): { lead: string; tail: string } {
  const parts = name.trim().split(/\s+/)
  if (parts.length < 2) return { lead: name, tail: '' }
  const surname = parts.length > 2 && NAME_SUFFIX.test(parts[parts.length - 1]) ? 2 : 1
  return { lead: parts.slice(0, -surname).join(' '), tail: parts.slice(-surname).join(' ') }
}

function rosterLabel(player: Player | null): string {
  if (!player) return ''
  if (player.status === 'ONTEAM' && player.fantasy_team_name) return `Rostered by ${player.fantasy_team_name}`
  if (player.status === 'WAIVERS') return 'Waivers'
  return 'Free agent'
}

function referencePool(players: Player[], categories: string[], reverse: Set<string>): Player[] {
  const available = partitionByDataAvailability(players).available.filter((player) => player.stats.gp > 0)
  if (available.length < 2) return []
  const weights = Object.fromEntries(categories.map((cat) => [cat, 1])) as Record<RankingCategory, number>
  return computePlayerRankings(
    available,
    { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights },
    categories,
    reverse,
  ).map((row) => row.player)
}

/** A run of games as one player line (totals, gp = the games), so it scores
 * against the pool the way a season line does. */
function gamesAsPlayer(games: PlayerGameLogGame[]): Player {
  const sum = (pick: (game: PlayerGameLogGame) => number) => games.reduce((total, game) => total + pick(game), 0)
  const fgm = sum((g) => g.fgm)
  const fga = sum((g) => g.fga)
  const ftm = sum((g) => g.ftm)
  const fta = sum((g) => g.fta)
  const fg = fga > 0 ? fgm / fga : 0
  const ft = fta > 0 ? ftm / fta : 0
  const pts = sum((g) => g.pts)
  const reb = sum((g) => g.reb)
  const ast = sum((g) => g.ast)
  const stl = sum((g) => g.stl)
  const blk = sum((g) => g.blk)
  const threes = sum((g) => g.fg3m)
  return {
    player_name: '',
    pro_team: '',
    positions: [],
    team_id: 0,
    status: 'FREEAGENT',
    stats: {
      pts, reb, ast, stl, blk, fgm, fga, ftm, fta,
      fg_percentage: fg,
      ft_percentage: ft,
      three_pm: threes,
      minutes: sum((g) => g.minutes),
      gp: games.length,
      stats: { 'FG%': fg, 'FT%': ft, '3PM': threes, REB: reb, AST: ast, STL: stl, BLK: blk, TO: sum((g) => g.tov), PTS: pts },
    },
  }
}

function gameAsPlayer(game: PlayerGameLogGame): Player {
  return gamesAsPlayer([game])
}

function compositeZ(game: PlayerGameLogGame, pool: Player[], categories: string[], reverse: Set<string>, weights: CategoryWeights): number {
  const scores = categoryZAgainstPool(gameAsPlayer(game), pool, 'per_game', categories, reverse)
  const values = categories.map((cat) => scores[cat] * (weights[cat] ?? 1)).filter((value) => Number.isFinite(value))
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function lastPlayed(games: PlayerGameLogGame[], count = 15): PlayerGameLogGame[] {
  return [...games]
    .filter((game) => game.minutes > 0)
    .sort((a, b) => a.game_date.localeCompare(b.game_date))
    .slice(-count)
}

/** A counting category's number in one game. */
const GAME_FIELD: Partial<Record<string, (game: PlayerGameLogGame) => number>> = {
  '3PM': (game) => game.fg3m,
  REB: (game) => game.reb,
  AST: (game) => game.ast,
  STL: (game) => game.stl,
  BLK: (game) => game.blk,
  PTS: (game) => game.pts,
}
/** Makes and attempts behind a percentage category. */
const SHOT_FIELDS: Partial<Record<string, [(game: PlayerGameLogGame) => number, (game: PlayerGameLogGame) => number]>> = {
  'FG%': [(game) => game.fgm, (game) => game.fga],
  'FT%': [(game) => game.ftm, (game) => game.fta],
}
/** Usage is a share of his team's plays while he is on the floor, and five
 * players share them: the league's average is a fifth, by definition. */
export const LEAGUE_USAGE = 20

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

/** One leg of a trend line: a run of points that rises or falls as a whole. */
export interface TrendLeg {
  /** Index of the leg's first and last point; the next leg starts on `to`. */
  from: number
  to: number
  /** 1 rising, -1 falling, 0 flat. */
  dir: 1 | -1 | 0
}

/** A reversal smaller than this share of the line's range is a wobble, not a turn. */
export const TREND_TURN = 0.15

/** Splits a line into rising and falling legs the way a chartist's zigzag
 * does: the line keeps its direction until it gives back TREND_TURN of its
 * whole range from the leg's extreme, and the turn is then dated at that
 * extreme. Coloring a line step by step flickers on every wobble; by leg, it
 * changes color only where he really turned. */
export function trendLegs(values: number[]): TrendLeg[] {
  const last = values.length - 1
  if (last < 1) return []
  const turn = (Math.max(...values) - Math.min(...values)) * TREND_TURN
  if (turn === 0) return [{ from: 0, to: last, dir: 0 }]
  const legs: TrendLeg[] = []
  let start = 0
  let extreme = 0
  let dir: 1 | -1 | 0 = 0
  for (let i = 1; i <= last; i += 1) {
    if (dir === 0) {
      // Still looking for the first real move: away from the lowest or the highest point so far.
      if (values[i] > values[extreme] && values[i] - Math.min(...values.slice(0, i)) >= turn) dir = 1
      else if (values[i] < values[extreme] && Math.max(...values.slice(0, i)) - values[i] >= turn) dir = -1
      if (dir !== 0) {
        const origin = dir === 1 ? values.slice(0, i).lastIndexOf(Math.min(...values.slice(0, i))) : values.slice(0, i).lastIndexOf(Math.max(...values.slice(0, i)))
        if (origin > 0) legs.push({ from: 0, to: origin, dir: dir === 1 ? -1 : 1 })
        start = origin
      }
      extreme = i
    } else if ((values[i] - values[extreme]) * dir >= 0) {
      extreme = i
    } else if ((values[extreme] - values[i]) * dir >= turn) {
      legs.push({ from: start, to: extreme, dir })
      start = extreme
      extreme = i
      dir = dir === 1 ? -1 : 1
    }
  }
  if (dir === 0) dir = values[last] > values[0] ? 1 : values[last] < values[0] ? -1 : 0
  legs.push({ from: start, to: last, dir })
  return legs
}

/** How many games each point of a trend averages. */
export const TREND_GAMES = 5

/** For every value, the sum of the run of up to TREND_GAMES values ending
 * there and how many it holds: his first games average what he has played so
 * far (one game, then two...), so the line starts at his first game. */
function movingRuns(values: number[]): { total: number; games: number }[] {
  let total = 0
  return values.map((value, index) => {
    total += value
    if (index >= TREND_GAMES) total -= values[index - TREND_GAMES]
    return { total, games: Math.min(index + 1, TREND_GAMES) }
  })
}

/** A point for every game: a game with nothing to measure (no attempt in the
 * run, no usage recorded) holds the last value, and one before his first
 * measured game takes that first value. The line then lines up with the
 * games, and with the ownership band under it. Empty when nothing was measured. */
function heldOver(values: (number | null)[]): number[] {
  const first = values.find((value): value is number => value != null)
  if (first == null) return []
  let last = first
  return values.map((value) => (last = value ?? last))
}

function trend(cat: string, values: number[], level: number, league: number | null, z: number | null, percent = false): DossierTrend | null {
  if (values.length < 2 || !Number.isFinite(level)) return null
  const known = league != null && Number.isFinite(league) ? league : null
  return {
    cat,
    values,
    recent: percent ? `${level.toFixed(1)}%` : level.toFixed(1),
    level,
    league: known,
    delta: known == null ? null : level - known,
    percent,
    z: z != null && Number.isFinite(z) ? z : null,
  }
}

/** Every league category, then his minutes and usage, as a moving average
 * over the season: each point is his average over the TREND_GAMES games
 * ending there, or over what he has played so far in his first games, so
 * there is a point for every game. One game alone
 * is noise, and a season-long average stops moving by midseason; a short run
 * shows form. A percentage is makes over attempts across the run, never a
 * mean of nightly rates; a run with no attempt has no point. The big number
 * stays his season average, and the baseline of each chart is the league's
 * average: the mean of the pool his z-scores are measured against. */
function buildTrends(played: PlayerGameLogGame[], cats: string[], pool: Player[], seasonZ: Record<string, number> | null): DossierTrend[] {
  if (played.length < 2) return []
  const leagueOf = (pick: (player: Player) => number) => (pool.length ? mean(pool.map(pick)) : null)
  const moving = (values: number[]) => movingRuns(values).map((run) => run.total / run.games)
  const counted = (cat: string, values: number[], league: number | null, z: number | null) => (
    values.length ? trend(cat, moving(values), mean(values), league, z) : null
  )
  const out: (DossierTrend | null)[] = cats.map((cat) => {
    const league = leagueOf((player) => getRawValue(player, cat, 'per_game'))
    const shots = SHOT_FIELDS[cat]
    if (shots) {
      const made = played.map(shots[0])
      const tried = played.map(shots[1])
      const attempts = tried.reduce((sum, value) => sum + value, 0)
      if (attempts <= 0) return null
      const runs = movingRuns(tried)
      const values = movingRuns(made).map((makes, index) => (runs[index].total > 0 ? (makes.total / runs[index].total) * 100 : null))
      return trend(
        cat,
        heldOver(values),
        (made.reduce((sum, value) => sum + value, 0) / attempts) * 100,
        league == null ? null : (Math.abs(league) <= 1.5 ? league * 100 : league),
        seasonZ?.[cat] ?? null,
        true,
      )
    }
    const field = GAME_FIELD[cat]
    return field ? counted(cat, played.map(field), league, seasonZ?.[cat] ?? null) : null
  })
  out.push(counted('MIN', played.map((game) => game.minutes), leagueOf((player) => player.stats.minutes / Math.max(player.stats.gp, 1)), null))
  // Usage is missing on some nights: the run is his last TREND_GAMES measured games.
  const measured: number[] = []
  const usage = played.map((game) => {
    if (typeof game.usg !== 'number' || !Number.isFinite(game.usg)) return null
    measured.push(game.usg)
    return mean(measured.slice(-TREND_GAMES))
  })
  out.push(measured.length ? trend('USG', heldOver(usage), mean(measured), LEAGUE_USAGE, null) : null)
  return out.filter((row): row is DossierTrend => row != null)
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-11-28" (or a full ISO stamp) as "Nov 28", read as written: no time zone shifts the day. */
export function shortGameDay(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date)
  if (!match) return date
  const month = MONTHS[Number(match[2]) - 1]
  return month ? `${month} ${Number(match[3])}` : date
}

/** "Nov 2 – Dec 1" from a run of day labels; one day alone, nothing for none. */
function dayRange(labels: string[]): string {
  if (labels.length === 0) return ''
  const first = labels[0]
  const last = labels[labels.length - 1]
  return first === last ? first : `${first} – ${last}`
}

function gameLineup(game: PlayerGameLogGame): 'started' | 'bench' | 'ir' | null {
  const fantasy = game.fantasy
  if (!fantasy?.fantasy_team) return null
  if (fantasy.lineup_slot === 'IR') return 'ir'
  if (fantasy.started == null) return null
  return fantasy.started ? 'started' : 'bench'
}

function gameMatchup(game: PlayerGameLogGame): string {
  if (!game.opponent) return ''
  return game.is_home ? `vs ${game.opponent}` : `@${game.opponent}`
}

type HeroCopy = Pick<PlayerDossier, 'heroRank' | 'heroRankSub' | 'heroPool' | 'positionRanks' | 'heroZ' | 'heroZValue' | 'heroGp' | 'heroMpg'>

function heroCopy(summary: PlayerRankSummary | null, averages: PlayerStats | undefined): HeroCopy {
  const gp = averages?.gp ?? 0
  const mpg = averages && gp > 0 ? averages.minutes : null
  if (!summary) {
    return {
      heroRank: '—',
      heroRankSub: 'No rank this season',
      heroPool: 'No rank this season',
      positionRanks: [],
      heroZ: '—',
      heroZValue: null,
      heroGp: gp > 0 ? String(gp) : '—',
      heroMpg: mpg == null ? '—' : `${mpg.toFixed(1)} MPG`,
    }
  }
  const positionRanks = summary.positionRanks.map(({ position, rank }) => `#${rank} ${position}`)
  const positions = positionRanks.join(' · ')
  return {
    heroRank: summary.rank == null ? '—' : `#${summary.rank}`,
    heroRankSub: summary.rank == null
      ? `Outside ${summary.poolSize}${positions ? ` · ${positions}` : ''}`
      : `of ${summary.poolSize}${positions ? ` · ${positions}` : ''}`,
    heroPool: summary.rank == null ? `Outside ${summary.poolSize}` : `of ${summary.poolSize}`,
    positionRanks,
    heroZ: signedDossierZ(summary.totalZ),
    heroZValue: summary.totalZ,
    heroGp: gp > 0 ? String(Math.round(gp)) : '—',
    heroMpg: mpg == null ? '—' : `${mpg.toFixed(1)} MPG`,
  }
}

export function buildPlayerDossier(input: BuildPlayerDossierInput): PlayerDossier {
  const season = input.periods.find((period) => period.key === 'season') ?? null
  const categories = orderCategories(
    season?.categories?.length ? season.categories : ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS', 'TO'],
  )
  const reverse = new Set(season?.reverseCategories ?? [])
  const windowCats = windowCategories(categories)
  const seasonPlayers = season?.players ?? []
  const seasonSummary = seasonPlayers.length
    ? getPlayerRankSummary(seasonPlayers, Number(input.playerId), categories, reverse, input.weights)
    : null
  const averages = season?.stats?.averages

  const summaries = new Map(DOSSIER_PERIODS.map((key) => {
    const bundle = input.periods.find((period) => period.key === key)
    const summary = bundle?.players?.length
      ? getPlayerRankSummary(bundle.players, Number(input.playerId), categories, reverse, input.weights)
      : null
    return [key, summary] as const
  }))

  const periods: DossierPeriodHeader[] = DOSSIER_PERIODS.map((key) => {
    const summary = summaries.get(key) ?? null
    const gp = input.periods.find((period) => period.key === key)?.stats?.averages?.gp
    return {
      key,
      label: PERIOD_LABEL[key],
      rank: summary?.rank ?? null,
      poolSize: summary?.poolSize ?? null,
      totalZ: summary?.totalZ ?? null,
      gp: typeof gp === 'number' && Number.isFinite(gp) ? Math.round(gp) : null,
    }
  })

  const windows: DossierWindowRow[] = windowCats.map((cat) => ({
    cat,
    cells: DOSSIER_PERIODS.map((key) => {
      const bundle = input.periods.find((period) => period.key === key)
      const value = periodAverage(bundle?.stats?.averages, cat)
      const z = summaries.get(key)?.zScores[cat] ?? null
      return {
        value: formatDossierStat(cat, value),
        z: value == null ? null : z,
        detail: value == null ? null : madeAttDetail(bundle?.stats?.averages, cat),
      }
    }),
  }))

  const pool = seasonPlayers.length ? referencePool(seasonPlayers, windowCats, reverse) : []
  const played = input.games ? lastPlayed(input.games) : []
  // The season of his latest game: the log can reach back into earlier ones.
  const logSeason = played.length ? played[played.length - 1].season : ''
  const seasonLog = input.games ? lastPlayed(input.games.filter((game) => game.season === logSeason), Infinity) : []
  const games = pool.length >= 2
    ? played.map((game) => ({
      date: game.game_date,
      z: compositeZ(game, pool, windowCats, reverse, input.weights ?? {}),
      label: shortGameDay(game.game_date),
      matchup: gameMatchup(game),
      owner: game.fantasy?.fantasy_team ?? null,
      lineup: gameLineup(game),
    }))
    : []
  const ownerTeams: { abbr: string; name: string }[] = []
  for (const game of seasonLog) {
    const abbr = game.fantasy?.fantasy_team
    if (abbr && !ownerTeams.some((team) => team.abbr === abbr)) ownerTeams.push({ abbr, name: game.fantasy?.fantasy_team_name ?? abbr })
  }

  const name = input.bio?.display_name ?? 'Player'
  const { lead, tail } = splitName(name)
  const hero = heroCopy(seasonSummary, averages)
  const fantasyPositions = (input.fantasy?.positions ?? []).filter((position) => position && position !== 'Unknown')
  const position = fantasyPositions.length > 0 ? fantasyPositions.join('/') : input.bio?.position ?? ''

  return {
    playerId: input.playerId,
    name,
    nameLead: lead,
    nameTail: tail,
    teamLine: input.bio ? `${input.bio.team} (${input.bio.team_abbr})${position ? ` · ${position}` : ''}${input.bio.jersey_number ? ` · #${input.bio.jersey_number}` : ''}` : '',
    jersey: input.bio?.jersey_number ?? '',
    photoUrl: input.bio?.photo_url ?? null,
    rosterLabel: rosterLabel(input.fantasy),
    ...hero,
    periods,
    windowCats,
    windows,
    games,
    trends: buildTrends(seasonLog, windowCats, pool, seasonSummary?.zScores ?? null),
    seasonGames: seasonLog.length,
    seasonRange: dayRange(seasonLog.map((game) => shortGameDay(game.game_date))),
    owners: seasonLog.map((game) => game.fantasy?.fantasy_team ?? null),
    ownerTeams,
    gamesRange: dayRange(games.map((game) => game.label)),
    asOf: games.length ? games[games.length - 1].label : '',
    weights: input.weights,
  }
}

export function playerDossierContentKey(dossier: PlayerDossier): string {
  return [
    dossier.name,
    weightsParam(dossier.weights) ?? '',
    dossier.heroRank,
    dossier.heroZ,
    dossier.periods.map((period) => `${period.rank ?? ''}:${period.totalZ ?? ''}:${period.gp ?? ''}`).join(','),
    dossier.windows.map((row) => row.cells.map((cell) => `${cell.value}:${cell.z ?? ''}:${cell.detail ?? ''}`).join(',')).join('|'),
    dossier.games.map((game) => `${game.date}:${game.matchup}:${game.z.toFixed(2)}:${game.lineup ?? ''}`).join(','),
    dossier.owners.map((owner) => owner ?? '-').join(''),
    dossier.trends.map((row) => `${row.cat}:${row.recent}:${row.z?.toFixed(2) ?? ''}:${row.league?.toFixed(2) ?? ''}:${row.values.map((value) => value.toFixed(1)).join(' ')}`).join(','),
  ].join('#')
}
