import type { PlayerStint, Trade } from '../../types/activity'
import {
  SMALL_SAMPLE_GAMES,
  categoryValue,
  countedLine,
  formatDay,
  isPctCategory,
  makesAttempts,
  missedGames,
  sideRows,
  stintLine,
  type SideRow,
  type StatLine,
  type StatMode,
  type TradeOverrides,
} from '../../utils/leagueActivity'
import type { RecapStat } from '../../utils/dailyRecap'
import { teamAbbrev, teamName, type TeamLookup } from '../activity/teams'

/** What became of a traded player, and what to keep in mind reading his line. */
export interface TradeReportPill {
  tone: 'roster' | 'traded' | 'released' | 'warn'
  label: string
}

export interface TradeReportPlayer {
  /** ESPN id; zero or less when the feed has none, so there is no photo. */
  id: number
  name: string
  /** Left out of the totals by this viewer. */
  counted: boolean
  /** "Nov 9 – Nov 19 · 4 of 4 games" */
  meta: string
  gp: number
  /** Place and z among every player over the same dates; null with no games. */
  rank: { place: number; of: number } | null
  z: number | null
  /** His per-game line on the new roster, a category each. Empty with no games. */
  stats: RecapStat[]
  pills: TradeReportPill[]
}

export interface TradeReportSide {
  abbrev: string
  name: string
  gp: number
  /** Mean z of a game played by the counted players; null when none has one. */
  avgZ: number | null
  players: TradeReportPlayer[]
  /** Per-game value a category; `win` where this side has the better one. */
  categories: { label: string; value: string; win: boolean }[]
}

/** One line of "What each side got": a category, or the games played. */
export interface TradeReportRow {
  label: string
  /** Per game for each side (the games themselves on the GP line). */
  values: [string, string]
  /** The total behind it: "134", or made/attempted for a percentage. Empty on the GP line. */
  notes: [string, string]
  /** The first side's part of the bar, 0 to 1; a half when neither has a number. */
  share: number
  /** The side with the better per-game number; null when level, and on the GP line. */
  lead: 0 | 1 | null
  /** Each side's z in the category: the mean over the games its counted
   * players played. Null on the GP line and for a side with no scored games. */
  z: [number | null, number | null]
}

export interface TradeReport {
  tradeId: string
  /** "Nov 9, 2026" */
  date: string
  /** "52 days on · through Dec 31" */
  span: string
  sides: [TradeReportSide, TradeReportSide]
  /** Games played, then a category a line, as the Trades tab lists them. */
  rows: TradeReportRow[]
  /** Players this viewer left out of the totals. */
  leftOut: number
}

interface TradeReportInput {
  trade: Trade
  /** Every trade of the league, to date the one a player left in. */
  trades: Trade[]
  teams: TeamLookup
  categories: string[]
  seasonOver: boolean
  overrides: TradeOverrides
}

const MINUS = '−'
/** Categories where the smaller number is the better one. */
const LOWER_IS_BETTER = new Set(['TO'])
const DAY_MS = 86_400_000

/** A number with its sign, the poster's true minus, and no "−0.0". */
export function signedFixed(value: number, digits: number): string {
  const text = Math.abs(value).toFixed(digits)
  if (Number(text) === 0) return text
  return `${value < 0 ? MINUS : '+'}${text}`
}

/** A value as the poster prints it: percentages as "48.9", per game to a
 * tenth, totals whole. */
function formatValue(value: number | null, category: string, mode: StatMode): string {
  if (value === null) return '—'
  if (isPctCategory(category)) return (value * 100).toFixed(1)
  return mode === 'totals' ? String(Math.round(value)) : value.toFixed(1)
}

/** The side with the better number in a category: 0, 1, or null when level.
 * A side with no number loses to one that has it. Compared as printed, so two
 * values the poster shows alike never split a category. */
function categoryWinner(lines: [StatLine, StatLine], category: string, mode: StatMode): 0 | 1 | null {
  const [a, b] = lines.map(line => categoryValue(line, category, mode))
  if (a === null && b === null) return null
  if (a === null) return 1
  if (b === null) return 0
  if (formatValue(a, category, mode) === formatValue(b, category, mode)) return null
  return (a > b) !== LOWER_IS_BETTER.has(category) ? 0 : 1
}

const sharePart = (a: number | null, b: number | null) => {
  const x = a ?? 0
  const y = b ?? 0
  return x + y > 0 ? x / (x + y) : 0.5
}

/** "What each side got": the per-game number big, the total behind it small,
 * and the bar split between the sides as on the Trades tab. */
/** A side's z in one category: each counted player's, weighted by his games. */
function categoryZ(rows: SideRow[], category: string): number | null {
  const scored = rows.filter(row => row.counted && row.stint.games_played > 0 && row.stint.value?.cat_z[category] != null)
  const games = scored.reduce((sum, row) => sum + row.stint.games_played, 0)
  if (games === 0) return null
  return scored.reduce((sum, row) => sum + (row.stint.value?.cat_z[category] ?? 0) * row.stint.games_played, 0) / games
}

function versusRows(lines: [StatLine, StatLine], sides: [SideRow[], SideRow[]], categories: string[]): TradeReportRow[] {
  const pair = <T,>(of: (line: StatLine) => T): [T, T] => [of(lines[0]), of(lines[1])]
  return [
    { label: 'GP', values: pair(line => String(line.gp)), notes: ['', ''], share: sharePart(lines[0].gp, lines[1].gp), lead: null, z: [null, null] },
    ...categories.map(category => {
      const perGame = pair(line => categoryValue(line, category, 'per_game'))
      return {
        label: category,
        values: pair(line => formatValue(categoryValue(line, category, 'per_game'), category, 'per_game')),
        notes: pair(line => makesAttempts(line, category) ?? formatValue(categoryValue(line, category, 'totals'), category, 'totals')),
        share: sharePart(perGame[0], perGame[1]),
        lead: categoryWinner(lines, category, 'per_game'),
        z: [categoryZ(sides[0], category), categoryZ(sides[1], category)] as [number | null, number | null],
      }
    }),
  ]
}

function pills(row: SideRow, input: TradeReportInput): TradeReportPill[] {
  const stint = row.stint
  const list: TradeReportPill[] = []
  if (stint.exit === 'traded') {
    const onward = stint.exit_trade_id ? input.trades.find(trade => trade.id === stint.exit_trade_id) : undefined
    list.push({ tone: 'traded', label: onward ? `Traded on ${formatDay(onward.date)}` : 'Traded on' })
  } else if (stint.exit === 'released') {
    list.push({ tone: 'released', label: `Released ${formatDay(stint.end)}` })
    if (stint.picked_up_after) {
      list.push({
        tone: 'released',
        label: `To ${teamAbbrev(input.teams, stint.picked_up_after.team_id)} ${formatDay(stint.picked_up_after.date)}`,
      })
    }
  } else {
    list.push({ tone: 'roster', label: input.seasonOver ? 'On roster at season end' : 'Still on roster' })
  }
  // A player who never played says so in his line: no sample to call small.
  if (stint.games_played > 0 && stint.games_played < SMALL_SAMPLE_GAMES) list.push({ tone: 'warn', label: 'Small sample' })
  else if (stint.games_played > 0 && missedGames(stint)) list.push({ tone: 'warn', label: 'Missed games' })
  if (row.openSpot) list.push({ tone: 'warn', label: 'Open spot pickup' })
  if (!row.counted) list.push({ tone: 'warn', label: 'Not counted' })
  return list
}

function playerMeta(stint: PlayerStint): string {
  const dates = stint.start === stint.end ? formatDay(stint.start) : `${formatDay(stint.start)} – ${formatDay(stint.end)}`
  if (stint.team_games === 0) return `${dates} · no games`
  return `${dates} · ${stint.games_played} of ${stint.team_games} ${stint.team_games === 1 ? 'game' : 'games'}`
}

function player(row: SideRow, input: TradeReportInput): TradeReportPlayer {
  const stint = row.stint
  const line = stintLine(stint)
  return {
    id: stint.player_id,
    name: stint.name,
    counted: row.counted,
    meta: playerMeta(stint),
    gp: stint.games_played,
    rank: stint.value ? { place: stint.value.rank, of: stint.value.of } : null,
    z: stint.value ? stint.value.z : null,
    stats: stint.games_played === 0 ? [] : input.categories.map(category => ({
      label: category,
      value: formatValue(categoryValue(line, category, 'per_game'), category, 'per_game'),
    })),
    pills: pills(row, input),
  }
}

/** Mean z of a game played: each counted player's z, weighted by his games. */
function averageZ(rows: SideRow[]): number | null {
  const scored = rows.filter(row => row.counted && row.stint.value && row.stint.games_played > 0)
  const games = scored.reduce((sum, row) => sum + row.stint.games_played, 0)
  if (games === 0) return null
  return scored.reduce((sum, row) => sum + (row.stint.value?.z ?? 0) * row.stint.games_played, 0) / games
}

/** Best rank first; a player with no games, and so no rank, goes last. The
 * order the trade listed them in settles a tie. */
function byRank(rows: SideRow[]): SideRow[] {
  const place = (row: SideRow) => row.stint.value?.rank ?? Number.POSITIVE_INFINITY
  return rows.map((row, at) => ({ row, at })).sort((a, b) => place(a.row) - place(b.row) || a.at - b.at).map(({ row }) => row)
}

function reportSpan(trade: Trade, rows: SideRow[]): string {
  const last = rows.reduce((latest, row) => (row.stint.end > latest ? row.stint.end : latest), trade.date)
  const days = Math.round((Date.parse(`${last}T12:00:00Z`) - Date.parse(`${trade.date}T12:00:00Z`)) / DAY_MS)
  if (days <= 0) return 'Day of the trade'
  return `${days} ${days === 1 ? 'day' : 'days'} on · through ${formatDay(last)}`
}

/** The trade poster's content, from the same rows and choices the Trades tab
 * shows: who each side received and how he did there, and which side has the
 * better numbers, per game and in total. Two-team trades only. */
export function buildTradeReport(input: TradeReportInput): TradeReport | null {
  const { trade, teams, categories, overrides } = input
  if (trade.sides.length !== 2) return null
  const ids = trade.sides.map(side => side.team_id)
  // The open-spot pickup is part of the trade only for a viewer who counted it.
  const rows = ids.map(id => byRank(sideRows(trade, id, overrides).filter(row => !row.openSpot || row.counted)))
  const lines = rows.map(countedLine) as [StatLine, StatLine]
  const winners = categories.map(category => categoryWinner(lines, category, 'per_game'))

  const side = (index: 0 | 1): TradeReportSide => ({
    abbrev: teamAbbrev(teams, ids[index]),
    name: teamName(teams, ids[index]),
    gp: lines[index].gp,
    avgZ: averageZ(rows[index]),
    players: rows[index].map(row => player(row, input)),
    categories: categories.map((category, at) => ({
      label: category,
      value: formatValue(categoryValue(lines[index], category, 'per_game'), category, 'per_game'),
      win: winners[at] === index,
    })),
  })

  return {
    tradeId: trade.id,
    date: formatDay(trade.date, { month: 'short', day: 'numeric', year: 'numeric' }),
    span: reportSpan(trade, rows.flat()),
    sides: [side(0), side(1)],
    rows: versusRows(lines, rows as [SideRow[], SideRow[]], categories),
    leftOut: rows.flat().filter(row => !row.counted).length,
  }
}

/** Changes whenever the poster would: the image is made again. */
export function tradeReportContentKey(report: TradeReport): string {
  return JSON.stringify(report)
}

/** The caption that rides with the image. */
export function tradeReportMessage(report: TradeReport, url: string): string {
  const [a, b] = report.sides
  const names = (side: TradeReportSide) => side.players.map(p => p.name).join(', ') || 'no players'
  return [
    `Trade report · ${report.date}`,
    `${a.abbrev} got ${names(a)}`,
    `${b.abbrev} got ${names(b)}`,
    url,
  ].join('\n')
}

export function tradeReportUrl(tradeId: string): string {
  return `${window.location.origin}/activity?tab=trades&trade=${tradeId}`
}
