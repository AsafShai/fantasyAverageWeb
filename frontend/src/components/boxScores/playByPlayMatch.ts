import type { BoxPlay, GameBoxScore } from '../../types/boxScore'

export interface MinePlayer {
  id: string
  name: string
}

/** My players who appear in this game's box (played, or did not play). */
export function myPlayersInGame(game: GameBoxScore, mineIds: ReadonlySet<string> | undefined): MinePlayer[] {
  if (!mineIds || mineIds.size === 0) return []
  const out: MinePlayer[] = []
  const seen = new Set<string>()
  for (const team of [game.away, game.home]) {
    for (const player of [...team.starters, ...team.bench, ...team.did_not_play]) {
      const id = String(player.player_id || '')
      if (!id || seen.has(id) || !mineIds.has(id) || !player.name) continue
      seen.add(id)
      out.push({ id, name: player.name })
    }
  }
  return out
}

/** Which of my players a play involves: by ESPN participant id when the feed
 * carries them, otherwise by name in the text (boxes cached before ids). */
export function minePlayersIn(play: BoxPlay, mine: MinePlayer[]): MinePlayer[] {
  if (mine.length === 0 || play.kind === 'period') return []
  if (play.athlete_ids && play.athlete_ids.length > 0) {
    const ids = new Set(play.athlete_ids)
    return mine.filter(player => ids.has(player.id))
  }
  return mine.filter(player => play.text.includes(player.name))
}

export function periodName(period: number): string {
  if (period >= 1 && period <= 4) return `Q${period}`
  if (period === 5) return 'OT'
  if (period > 5) return `${period - 4}OT`
  return 'Other'
}
