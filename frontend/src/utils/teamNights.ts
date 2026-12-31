import type { ScheduleResponse } from '../types/api'
import { addDays, formatSlateDate, HIGH_VOLUME_GAMES, isBackToBackGameDay } from './slateWindow'

/** Nights of the Team page: who plays when, and the strip of dates above the players. */

export interface NbaGame {
  opponent: string
  home: boolean
}

/** Every NBA game, by `TEAM|date`. */
export type NbaGames = ReadonlyMap<string, NbaGame>

export function nbaGames(schedule: ScheduleResponse): NbaGames {
  const games = new Map<string, NbaGame>()
  for (const team of schedule.teams) {
    for (const game of team.games) {
      games.set(`${team.abbreviation}|${game.date}`, { opponent: game.opponent_abbreviation, home: game.is_home })
    }
  }
  return games
}

export const gameOn = (games: NbaGames, team: string, date: string) => games.get(`${team}|${date}`)

/** "vs BOS" at home, "@ BOS" away. */
export const versus = (game: NbaGame) => `${game.home ? 'vs' : '@'} ${game.opponent}`

/** The team's first game after `date`, within a week and a half (longer than any break but the All-Star one). */
export function nextGameAfter(games: NbaGames, team: string, date: string): (NbaGame & { date: string }) | null {
  for (let ahead = 1; ahead <= 10; ahead += 1) {
    const day = addDays(date, ahead)
    const game = gameOn(games, team, day)
    if (game) return { ...game, date: day }
  }
  return null
}

export interface NightCount {
  play: number
  b2b: number
}

/** How many of these players have an NBA game that night, and how many of those are half of a back-to-back. */
export function rosterNightCount(teams: readonly string[], games: NbaGames, date: string): NightCount {
  const playing = teams.filter(team => gameOn(games, team, date))
  return { play: playing.length, b2b: playing.filter(team => isBackToBackGameDay(games, team, date)).length }
}

export function gamesBetween(games: NbaGames, team: string, days: readonly { date: string }[]): number {
  return days.filter(day => gameOn(games, team, day.date)).length
}

/** NBA games of a night, as the Schedule page reads them: 10 or more is high volume, 5 or fewer is low. */
export type SlateVolume = 'none' | 'low' | 'normal' | 'high'
const LOW_VOLUME_GAMES = 5

export function slateVolume(games: number): SlateVolume {
  if (games <= 0) return 'none'
  if (games >= HIGH_VOLUME_GAMES) return 'high'
  return games <= LOW_VOLUME_GAMES ? 'low' : 'normal'
}

export interface StripNight {
  date: string
  weekday: string
  day: string
  today: boolean
  /** Missing while it is not known: a past night the server has no roster of. */
  count: NightCount | null
}

export interface StripMonth {
  key: string
  /** "Dec" */
  label: string
  /** "December 2026" */
  name: string
  nights: StripNight[]
}

/** Every night from the first to the last, in months. */
export function stripMonths(
  first: string, last: string, today: string, countOf: (date: string) => NightCount | null,
): StripMonth[] {
  const months: StripMonth[] = []
  for (let date = first; date <= last; date = addDays(date, 1)) {
    const key = date.slice(0, 7)
    if (months[months.length - 1]?.key !== key) {
      months.push({
        key,
        label: formatSlateDate(date, { month: 'short' }),
        name: formatSlateDate(date, { month: 'long', year: 'numeric' }),
        nights: [],
      })
    }
    months[months.length - 1].nights.push({
      date,
      weekday: formatSlateDate(date, { weekday: 'short' }),
      day: String(Number(date.slice(8))),
      today: date === today,
      count: countOf(date),
    })
  }
  return months
}

/** "Wednesday, December 30: 7 play, 3 on a back-to-back" */
export function nightLabel(night: StripNight): string {
  const day = `${night.today ? 'Today, ' : ''}${formatSlateDate(night.date, { weekday: 'long', month: 'long', day: 'numeric' })}`
  if (!night.count) return day
  if (night.count.play === 0) return `${day}: no player has a game`
  const b2b = night.count.b2b > 0 ? `, ${night.count.b2b} on a back-to-back` : ''
  return `${day}: ${night.count.play} ${night.count.play === 1 ? 'player has' : 'players have'} a game${b2b}`
}
