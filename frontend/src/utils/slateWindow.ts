import type { ScheduleCalendarDay, ScheduleResponse } from '../types/api'
import { toLocalIso } from './dateRange'

export const HIGH_VOLUME_GAMES = 10

export interface SlateMatchup {
  away: string
  home: string
}

export interface SlateDay {
  date: string
  slateSize: number
  highVolume: boolean
  matchups: SlateMatchup[]
}

export interface SlateTeamRow {
  abbreviation: string
  teamName: string
  plays: boolean[]
  games: number
  b2b: number
  nextIndex: number
  delta: number
}

export interface SlateWindow {
  days: SlateDay[]
  rows: SlateTeamRow[]
  modalGames: number
  minGames: number
  maxGames: number
  ordinaryTeams: number
  totalGames: number
  highVolumeNights: number
  darkNights: number
}

/** Today as ESPN dates games: the US Eastern calendar day, not the viewer's.
 *  toISOString() would give the UTC day, which is already tomorrow between
 *  7pm and midnight ET — that dropped the in-progress slate from the window. */
export function easternToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
}

/** The day Box Scores shows by default. Unlike easternToday() it rolls over at
 *  09:00 ET (~16:00 Israel), not midnight: the last games end around 01:00 ET,
 *  and the first tip is hours after 09:00 ET, so until then "today" is still
 *  the slate that just finished. */
export const SLATE_ROLLOVER_HOUR_ET = 9

export function nbaSlateToday(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() - SLATE_ROLLOVER_HOUR_ET * 60 * 60 * 1000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(shifted)
}

/** The night the Team page opens on when it is not the server's own: from midnight
 *  ET until the 09:00 rollover, last night. '' = the server's night. */
export function teamOpeningNight(): string {
  const night = nbaSlateToday()
  return night < easternToday() ? night : ''
}

export function firstScheduleDay(days: ScheduleCalendarDay[]): string {
  const today = easternToday()
  return days.find(day => day.date >= today)?.date ?? days[0]?.date ?? ''
}

export function formatSlateDate(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', options).format(new Date(`${date}T12:00:00`))
}

// Calendar-day arithmetic stays in local time end to end: converting a local
// noon back through toISOString() lands on the previous UTC day for viewers at
// UTC+12 and beyond.
export function addDays(date: string, amount: number): string {
  const next = new Date(`${date}T12:00:00`)
  next.setDate(next.getDate() + amount)
  return toLocalIso(next)
}

/** Consecutive Eastern days starting today. Seven is the default schedule window. */
export const WEEK_SCHEDULE_LENGTH = 7

export interface WeekScheduleDay {
  date: string
  weekday: string
  label: string
}

export function weekScheduleDays(today: string = easternToday(), length: number = WEEK_SCHEDULE_LENGTH): WeekScheduleDay[] {
  return Array.from({ length }, (_, offset) => {
    const date = addDays(today, offset)
    return {
      date,
      weekday: formatSlateDate(date, { weekday: 'short' }),
      label: formatSlateDate(date, { month: 'short', day: 'numeric' }),
    }
  })
}

/** Every NBA game as the pages write it, by `TEAM|date`: "vs BOS" at home, "@ BOS" away. */
export function opponentsByTeamDate(schedule: ScheduleResponse): Map<string, string> {
  const opponents = new Map<string, string>()
  for (const team of schedule.teams) {
    for (const game of team.games) {
      opponents.set(`${team.abbreviation}|${game.date}`, `${game.is_home ? 'vs' : '@'} ${game.opponent_abbreviation}`)
    }
  }
  return opponents
}

export function weekOpponent(
  opponents: Map<string, string>,
  abbreviation: string,
  date: string,
): string | undefined {
  return opponents.get(`${abbreviation}|${date}`)
}

export function weekGameCount(
  opponents: Map<string, string>,
  abbreviation: string,
  days: readonly { date: string }[],
): number {
  return days.reduce(
    (count, day) => count + (weekOpponent(opponents, abbreviation, day.date) ? 1 : 0),
    0,
  )
}

export function teamPlaysOnDate(
  opponents: ReadonlyMap<string, unknown>,
  abbreviation: string,
  date: string,
): boolean {
  return opponents.has(`${abbreviation}|${date}`)
}

/** Either night of a back-to-back: the team plays on `date` and again the day before or after. */
export function isBackToBackGameDay(
  opponents: ReadonlyMap<string, unknown>,
  abbreviation: string,
  date: string,
): boolean {
  if (!teamPlaysOnDate(opponents, abbreviation, date)) return false
  return (
    teamPlaysOnDate(opponents, abbreviation, addDays(date, -1)) ||
    teamPlaysOnDate(opponents, abbreviation, addDays(date, 1))
  )
}

/** Monday-start week key, matching how fantasy weeks are usually drawn. */
export function weekStart(date: string): string {
  const value = new Date(`${date}T12:00:00`)
  const mondayOffset = (value.getDay() + 6) % 7
  value.setDate(value.getDate() - mondayOffset)
  return toLocalIso(value)
}

/** Column key for the season density table (months or weeks) at a given Eastern date. */
export function scheduleGrainColumnKey(
  grain: 'months' | 'weeks',
  date: string = easternToday(),
): string {
  if (grain === 'months') {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'long' }).format(
      new Date(`${date}T12:00:00`),
    )
  }
  return weekStart(date)
}

export function matchupsByDate(schedule: ScheduleResponse): Map<string, SlateMatchup[]> {
  const byDate = new Map<string, SlateMatchup[]>()
  const seen = new Set<string>()
  for (const team of schedule.teams) {
    for (const game of team.games) {
      if (seen.has(game.game_id)) continue
      seen.add(game.game_id)
      const matchup: SlateMatchup = game.is_home
        ? { away: game.opponent_abbreviation, home: team.abbreviation }
        : { away: team.abbreviation, home: game.opponent_abbreviation }
      const existing = byDate.get(game.date)
      if (existing) existing.push(matchup)
      else byDate.set(game.date, [matchup])
    }
  }
  for (const matchups of byDate.values()) {
    matchups.sort((a, b) => a.away.localeCompare(b.away))
  }
  return byDate
}

export function buildSlateWindow(
  schedule: ScheduleResponse,
  startDate: string,
  endDate: string,
  matchups: Map<string, SlateMatchup[]>
): SlateWindow {
  const days: SlateDay[] = schedule.calendar_days
    .filter(day => day.date >= startDate && day.date <= endDate)
    .map(day => ({
      date: day.date,
      slateSize: day.slate_size,
      highVolume: day.high_volume,
      matchups: matchups.get(day.date) ?? [],
    }))

  const dayIndex = new Map(days.map((day, index) => [day.date, index]))
  const rows: SlateTeamRow[] = schedule.teams.map(team => {
    const plays = new Array<boolean>(days.length).fill(false)
    for (const game of team.games) {
      const index = dayIndex.get(game.date)
      if (index !== undefined) plays[index] = true
    }
    let games = 0
    let b2b = 0
    let nextIndex = -1
    plays.forEach((playing, index) => {
      if (!playing) return
      games += 1
      if (index > 0 && plays[index - 1]) b2b += 1
      if (nextIndex === -1) nextIndex = index
    })
    return {
      abbreviation: team.abbreviation,
      teamName: team.team_name,
      plays,
      games,
      b2b,
      nextIndex,
      delta: 0,
    }
  })

  const counts = new Map<number, number>()
  for (const row of rows) counts.set(row.games, (counts.get(row.games) ?? 0) + 1)
  let modalGames = 0
  let ordinaryTeams = 0
  for (const [value, count] of counts) {
    if (count > ordinaryTeams || (count === ordinaryTeams && value > modalGames)) {
      modalGames = value
      ordinaryTeams = count
    }
  }
  for (const row of rows) row.delta = row.games - modalGames

  const gameCounts = rows.map(row => row.games)
  return {
    days,
    rows,
    modalGames,
    ordinaryTeams,
    minGames: gameCounts.length ? Math.min(...gameCounts) : 0,
    maxGames: gameCounts.length ? Math.max(...gameCounts) : 0,
    totalGames: days.reduce((sum, day) => sum + day.slateSize, 0),
    highVolumeNights: days.filter(day => day.slateSize >= HIGH_VOLUME_GAMES).length,
    darkNights: days.filter(day => day.slateSize === 0).length,
  }
}
