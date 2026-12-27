import type { BoxPlay, GameBoxScore } from '../../types/boxScore'
import { minePlayersIn, type MinePlayer } from './playByPlayMatch'
import type { MyAppearance } from './myPlayerGroups'

export interface MineLivePlay {
  key: string
  game: GameBoxScore
  play: BoxPlay
  mineIds: string[]
  mineNames: string[]
  matchup: string
}

export interface PlayFilterPlayer {
  id: string
  name: string
}

export interface PlayFilterGame {
  id: string
  label: string
  awayAbbr: string
  homeAbbr: string
  awayLogo: string
  homeLogo: string
  players: PlayFilterPlayer[]
}

export const PLAY_EVENT_TYPES = [
  'make',
  'miss',
  'foul',
  'steal',
  'block',
  'rebound',
  'turnover',
  'sub',
  'timeout',
  'other',
] as const

export type PlayEventType = (typeof PLAY_EVENT_TYPES)[number]

export const PLAY_EVENT_LABEL: Record<PlayEventType, string> = {
  make: 'Make',
  miss: 'Miss',
  foul: 'Foul',
  steal: 'Steal',
  block: 'Block',
  rebound: 'Rebound',
  turnover: 'Turnover',
  sub: 'Sub',
  timeout: 'Timeout',
  other: 'Other',
}

/** Event types this play belongs to. A steal can also be a turnover. */
export function playEventTypes(play: BoxPlay): PlayEventType[] {
  const text = play.text.toLowerCase()
  const types: PlayEventType[] = []
  if (play.scoring || play.kind === 'score' || /\bmakes\b/.test(text)) types.push('make')
  if (/\bmisses\b/.test(text)) types.push('miss')
  if (/\bfoul\b/.test(text)) types.push('foul')
  if (/\bsteal/.test(text)) types.push('steal')
  if (/\bblock/.test(text)) types.push('block')
  if (/\brebound\b/.test(text)) types.push('rebound')
  if (/\bturnover\b/.test(text) || /lost ball/.test(text) || /bad pass/.test(text) || /traveling/.test(text)) {
    types.push('turnover')
  }
  if (play.kind === 'sub' || /enters the game/.test(text)) types.push('sub')
  if (play.kind === 'timeout' || /timeout/.test(text)) types.push('timeout')
  return types.length > 0 ? types : ['other']
}

export function playEventTypesIn(plays: readonly MineLivePlay[]): PlayEventType[] {
  const seen = new Set<PlayEventType>()
  for (const row of plays) {
    for (const type of playEventTypes(row.play)) seen.add(type)
  }
  return PLAY_EVENT_TYPES.filter(type => seen.has(type))
}

const QUARTER_SECONDS = 12 * 60
const OVERTIME_SECONDS = 5 * 60

/** Seconds left on the clock. Lower means later in the period. */
export function clockRemaining(clock: string): number {
  const match = /^(\d+):(\d+(?:\.\d+)?)$/.exec(clock.trim())
  if (!match) return 0
  return Number(match[1]) * 60 + Number(match[2])
}

/** Game-clock seconds from tip to this play. Used when ESPN has no wallclock. */
function elapsedGameSeconds(play: BoxPlay): number {
  const period = play.period
  if (period <= 0) return 0
  const length = period <= 4 ? QUARTER_SECONDS : OVERTIME_SECONDS
  const start = period <= 4 ? (period - 1) * QUARTER_SECONDS : 4 * QUARTER_SECONDS + (period - 5) * OVERTIME_SECONDS
  return start + Math.max(0, length - clockRemaining(play.clock))
}

/** When the play happened, in epoch ms. Wallclock first, then tip-off plus game clock. */
export function playHappenedAt(game: GameBoxScore, play: BoxPlay): number {
  const wall = Date.parse(play.wallclock ?? '')
  if (Number.isFinite(wall)) return wall
  const start = Date.parse(game.start_time)
  const base = Number.isFinite(start) ? start : 0
  return base + elapsedGameSeconds(play) * 1000
}

function started(status: string): boolean {
  return status === 'live' || status === 'final'
}

/** Games that have tipped and include a rostered player. Upcoming games are left out. */
export function minePlayGameIds(appearances: readonly MyAppearance[]): string[] {
  const ids: string[] = []
  const seen = new Set<string>()
  for (const row of appearances) {
    if (!started(row.game.status) || seen.has(row.game.game_id)) continue
    seen.add(row.game.game_id)
    ids.push(row.game.game_id)
  }
  return ids
}

export function liveMineGameIds(appearances: readonly MyAppearance[]): string[] {
  const ids: string[] = []
  const seen = new Set<string>()
  for (const row of appearances) {
    if (row.game.status !== 'live' || seen.has(row.game.game_id)) continue
    seen.add(row.game.game_id)
    ids.push(row.game.game_id)
  }
  return ids
}

export function minePlayersForGame(appearances: readonly MyAppearance[], gameId: string): MinePlayer[] {
  const seen = new Set<string>()
  const out: MinePlayer[] = []
  for (const row of appearances) {
    if (row.game.game_id !== gameId || seen.has(row.playerId) || !row.name) continue
    seen.add(row.playerId)
    out.push({ id: row.playerId, name: row.name })
  }
  return out
}

/**
 * Every play a rostered player is in, across live and finished games, newest
 * first by when the play happened. Upcoming boxes are ignored even if they
 * are passed in.
 */
export function collectMineLivePlays(
  boxes: readonly GameBoxScore[],
  appearances: readonly MyAppearance[],
): MineLivePlay[] {
  const rows: Array<MineLivePlay & { order: number; happenedAt: number }> = []
  for (const game of boxes) {
    if (!started(game.status)) continue
    const mine = minePlayersForGame(appearances, game.game_id)
    if (mine.length === 0) continue
    const plays = game.plays ?? []
    plays.forEach((play, index) => {
      const involved = minePlayersIn(play, mine)
      if (involved.length === 0) return
      rows.push({
        key: `${game.game_id}-${play.id}`,
        game,
        play,
        mineIds: involved.map(player => player.id),
        mineNames: involved.map(player => player.name),
        matchup: `${game.away.abbreviation} @ ${game.home.abbreviation}`,
        order: index,
        happenedAt: playHappenedAt(game, play),
      })
    })
  }
  rows.sort((a, b) =>
    b.happenedAt - a.happenedAt
    || b.game.start_time.localeCompare(a.game.start_time)
    || a.game.game_id.localeCompare(b.game.game_id)
    || b.order - a.order,
  )
  return rows
}

/** Games that have plays, each with the rostered players who appear in them. */
export function playFilterGames(
  plays: readonly MineLivePlay[],
  appearances: readonly MyAppearance[],
): PlayFilterGame[] {
  const playersByGame = new Map<string, Set<string>>()
  const gameById = new Map<string, GameBoxScore>()
  for (const row of plays) {
    gameById.set(row.game.game_id, row.game)
    const ids = playersByGame.get(row.game.game_id) ?? new Set<string>()
    for (const id of row.mineIds) ids.add(id)
    playersByGame.set(row.game.game_id, ids)
  }
  const games: PlayFilterGame[] = []
  const seenGames = new Set<string>()
  for (const row of appearances) {
    const gameId = row.game.game_id
    if (seenGames.has(gameId)) continue
    const ids = playersByGame.get(gameId)
    const game = gameById.get(gameId)
    if (!ids || !game) continue
    seenGames.add(gameId)
    const players: PlayFilterPlayer[] = []
    const seenPlayers = new Set<string>()
    for (const appearance of appearances) {
      if (appearance.game.game_id !== gameId || seenPlayers.has(appearance.playerId) || !ids.has(appearance.playerId)) continue
      seenPlayers.add(appearance.playerId)
      players.push({ id: appearance.playerId, name: appearance.name })
    }
    if (players.length === 0) continue
    games.push({
      id: gameId,
      label: `${game.away.abbreviation} @ ${game.home.abbreviation}`,
      awayAbbr: game.away.abbreviation,
      homeAbbr: game.home.abbreviation,
      awayLogo: game.away.logo,
      homeLogo: game.home.logo,
      players,
    })
  }
  return games
}

export function filterMineLivePlays(
  plays: readonly MineLivePlay[],
  eventTypes: ReadonlySet<PlayEventType> | null,
  playerIds: ReadonlySet<string> | null,
): MineLivePlay[] {
  return plays.filter(row => {
    if (playerIds && !row.mineIds.some(id => playerIds.has(id))) return false
    if (eventTypes && !playEventTypes(row.play).some(type => eventTypes.has(type))) return false
    return true
  })
}
