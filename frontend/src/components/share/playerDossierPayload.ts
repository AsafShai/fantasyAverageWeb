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
  /** Best overall z among the four windows. */
  best: boolean
}

export interface DossierCatTile {
  cat: string
  value: string
  z: number | null
  rank: number | null
}

export interface DossierWindowCell {
  value: string
  /** Category z-score for this window. Positive is good. */
  z: number | null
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
}

/** One stat over every game he played this season, oldest first, in its own units. */
export interface DossierTrend {
  /** "PTS", "FG%", "MIN", "USG". */
  cat: string
  /** The stat in each game: points, rebounds, the night's percentage (0-100). */
  values: number[]
  /** His average over those games, as text ("33.7", "53.4%"). */
  recent: string
  /** The same average as a number, in the units of `values`. */
  level: number
  /** The league's average for the stat, the chart's baseline. Null when unknown. */
  league: number | null
  /** level minus league. */
  delta: number | null
  /** A percentage: values run 0-100 and read with a % sign. */
  percent: boolean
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
  tiles: DossierCatTile[]
  windowCats: string[]
  windows: DossierWindowRow[]
  games: DossierGamePoint[]
  /** The league's categories, then his minutes and usage, game by game over the season. */
  trends: DossierTrend[]
  /** How many games the trends cover, and their first to last day ("Oct 22 – Dec 1"). */
  seasonGames: number
  seasonRange: string
  /** First to last day of the charted games: "Nov 2 – Dec 1". Empty with no games. */
  gamesRange: string
  /** Day of his latest charted game: "Dec 1". Empty with no games. */
  asOf: string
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

/** 1-based rank in one category. Higher is better unless the category is reversed. */
export function categoryPlace(players: Player[], playerId: number, cat: string, reverse: boolean): number | null {
  const pool = partitionByDataAvailability(players).available.filter((player) => player.stats.gp > 0 && player.player_id != null)
  if (!pool.some((player) => player.player_id === playerId)) return null
  const ranked = [...pool].sort((a, b) => {
    const av = getRawValue(a, cat, 'per_game')
    const bv = getRawValue(b, cat, 'per_game')
    return reverse ? av - bv : bv - av
  })
  const index = ranked.findIndex((player) => player.player_id === playerId)
  return index >= 0 ? index + 1 : null
}

function splitName(name: string): { lead: string; tail: string } {
  const parts = name.trim().split(/\s+/)
  if (parts.length < 2) return { lead: name, tail: '' }
  return { lead: parts.slice(0, -1).join(' '), tail: parts[parts.length - 1] }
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

function compositeZ(game: PlayerGameLogGame, pool: Player[], categories: string[], reverse: Set<string>): number {
  const scores = categoryZAgainstPool(gameAsPlayer(game), pool, 'per_game', categories, reverse)
  const values = categories.map((cat) => scores[cat]).filter((value) => Number.isFinite(value))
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

function trend(cat: string, values: number[], level: number, league: number | null, percent = false): DossierTrend | null {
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
  }
}

/** Every league category in its own units, game by game, then his minutes and
 * usage, over the season. The baseline of each is the league's average: the mean of the same
 * pool his z-scores are measured against. A percentage's average is makes over
 * attempts across the games, never a mean of nightly rates; a night with no
 * attempts has no point. */
function buildTrends(played: PlayerGameLogGame[], cats: string[], pool: Player[]): DossierTrend[] {
  if (played.length < 2) return []
  const leagueOf = (pick: (player: Player) => number) => (pool.length ? mean(pool.map(pick)) : null)
  const sum = (pick: (game: PlayerGameLogGame) => number) => played.reduce((total, game) => total + pick(game), 0)
  const out: (DossierTrend | null)[] = cats.map((cat) => {
    const shots = SHOT_FIELDS[cat]
    if (shots) {
      const [made, tried] = shots
      const attempts = sum(tried)
      if (attempts <= 0) return null
      const league = leagueOf((player) => getRawValue(player, cat, 'per_game'))
      return trend(
        cat,
        played.filter((game) => tried(game) > 0).map((game) => (made(game) / tried(game)) * 100),
        (sum(made) / attempts) * 100,
        league == null ? null : (Math.abs(league) <= 1.5 ? league * 100 : league),
        true,
      )
    }
    const field = GAME_FIELD[cat]
    if (!field) return null
    const values = played.map(field)
    return trend(cat, values, mean(values), leagueOf((player) => getRawValue(player, cat, 'per_game')))
  })
  const minutes = played.map((game) => game.minutes)
  out.push(trend('MIN', minutes, mean(minutes), leagueOf((player) => player.stats.minutes / Math.max(player.stats.gp, 1))))
  const usage = played.map((game) => game.usg).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  out.push(usage.length ? trend('USG', usage, mean(usage), LEAGUE_USAGE) : null)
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
    ? getPlayerRankSummary(seasonPlayers, Number(input.playerId), categories, reverse)
    : null
  const averages = season?.stats?.averages

  const summaries = new Map(DOSSIER_PERIODS.map((key) => {
    const bundle = input.periods.find((period) => period.key === key)
    const summary = bundle?.players?.length
      ? getPlayerRankSummary(bundle.players, Number(input.playerId), categories, reverse)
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
      best: false,
    }
  })
  const bestZ = periods.reduce<number | null>((best, period) => {
    if (period.totalZ == null) return best
    return best == null || period.totalZ > best ? period.totalZ : best
  }, null)
  if (bestZ != null && periods.filter((period) => period.totalZ === bestZ).length === 1) {
    periods.forEach((period) => { period.best = period.totalZ === bestZ })
  }

  // Turnovers stay out of the poster, as in the windows; the rank and z still count them.
  const tiles: DossierCatTile[] = windowCats.map((cat) => ({
    cat,
    value: formatDossierStat(cat, periodAverage(averages, cat)),
    z: seasonSummary ? seasonSummary.zScores[cat] ?? null : null,
    rank: seasonPlayers.length ? categoryPlace(seasonPlayers, Number(input.playerId), cat, reverse.has(cat)) : null,
  }))

  const windows: DossierWindowRow[] = windowCats.map((cat) => ({
    cat,
    cells: DOSSIER_PERIODS.map((key) => {
      const bundle = input.periods.find((period) => period.key === key)
      const value = periodAverage(bundle?.stats?.averages, cat)
      const z = summaries.get(key)?.zScores[cat] ?? null
      return { value: formatDossierStat(cat, value), z: value == null ? null : z }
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
      z: compositeZ(game, pool, windowCats, reverse),
      label: shortGameDay(game.game_date),
      matchup: gameMatchup(game),
    }))
    : []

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
    tiles,
    windowCats,
    windows,
    games,
    trends: buildTrends(seasonLog, windowCats, pool),
    seasonGames: seasonLog.length,
    seasonRange: dayRange(seasonLog.map((game) => shortGameDay(game.game_date))),
    gamesRange: dayRange(games.map((game) => game.label)),
    asOf: games.length ? games[games.length - 1].label : '',
  }
}

export function playerDossierContentKey(dossier: PlayerDossier): string {
  return [
    dossier.name,
    dossier.heroRank,
    dossier.heroZ,
    dossier.periods.map((period) => `${period.rank ?? ''}:${period.totalZ ?? ''}:${period.gp ?? ''}`).join(','),
    dossier.windows.map((row) => row.cells.map((cell) => `${cell.value}:${cell.z ?? ''}`).join(',')).join('|'),
    dossier.games.map((game) => `${game.date}:${game.matchup}:${game.z.toFixed(2)}`).join(','),
    dossier.trends.map((row) => `${row.cat}:${row.recent}:${row.league?.toFixed(2) ?? ''}:${row.values.map((value) => value.toFixed(1)).join(' ')}`).join(','),
  ].join('#')
}
