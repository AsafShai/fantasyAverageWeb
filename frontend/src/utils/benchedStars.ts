import type { LineupSlots, NextGame, Player } from '../types/api'
import type { InjuryBadgeInfo } from '../types/injury'
import { injuryBadgeFor } from './injuryBadges'
import { isTonight } from './nextGame'
import { SLOT_MULTIPLICITY, SLOT_NAMES } from './slotProjection'
import { isStarterSlot, playerFillsSlot } from './teamHints/lineupSlots'

export type BenchPeriod = 'any' | 'season' | 'month'

export interface BenchedStar {
  player: Player & { player_id: number }
  game: NextGame
  injury: InjuryBadgeInfo | null
  seasonRank: number | null
  monthRank: number | null
}

type Ranks = Map<number, { rank: number }>

export interface BenchedStarsInput {
  /** Every player, for his fantasy team, positions and NBA team. */
  players: Player[]
  slots: LineupSlots['slots']
  nextGames: Partial<Record<string, NextGame>>
  injuries: Map<string, InjuryBadgeInfo>
  seasonRanks: Ranks
  monthRanks: Ranks
  slateToday: string
}

/** Not expected to play, so nothing to notice. Questionable and Day-To-Day stay, with their badge. */
const UNLIKELY_TO_PLAY = new Set(['Out', 'Doubtful', 'Suspended'])
/** A starter this many places behind him (or fewer) is about as good. */
const ABOUT_AS_GOOD = 50
const UNRANKED = Number.POSITIVE_INFINITY

/** Players on a fantasy bench who play tonight and would improve the lineup, whatever their rank. */
export function benchedTonight(input: BenchedStarsInput): BenchedStar[] {
  const rankOf = (ranks: Ranks, p: Player) => ranks.get(p.player_id ?? 0)?.rank ?? null
  const bestRank = (p: Player) => Math.min(rankOf(input.seasonRanks, p) ?? UNRANKED, rankOf(input.monthRanks, p) ?? UNRANKED)
  const slotOf = (p: Player) => input.slots[p.player_id ?? 0]
  const gameTonight = (p: Player) => {
    const game = input.nextGames[p.pro_team]
    return game && isTonight(game, input.slateToday) ? game : null
  }
  const canPlay = (p: Player) =>
    gameTonight(p) !== null && !UNLIKELY_TO_PLAY.has(injuryBadgeFor(input.injuries, p.player_name)?.status ?? '')

  const rosters = new Map<number, Player[]>()
  for (const p of input.players) {
    if (p.status !== 'ONTEAM' || p.team_id <= 0 || !slotOf(p)) continue
    rosters.set(p.team_id, [...(rosters.get(p.team_id) ?? []), p])
  }

  /** False when every spot he can play already holds someone about as good. */
  const hasRoom = (p: Player, starters: Player[]) =>
    SLOT_NAMES.filter(slot => playerFillsSlot(p.positions, slot)).some(slot => {
      const inSlot = starters.filter(s => slotOf(s) === slot)
      return inSlot.length < SLOT_MULTIPLICITY[slot] ||
        inSlot.some(s => !canPlay(s) || bestRank(s) - bestRank(p) >= ABOUT_AS_GOOD)
    })

  return [...rosters.values()].flatMap(roster => {
    const starters = roster.filter(p => isStarterSlot(slotOf(p)))
    return roster.flatMap(p => {
      const game = gameTonight(p)
      if (slotOf(p) !== 'BE' || !game || !canPlay(p) || !hasRoom(p, starters)) return []
      return [{
        player: { ...p, player_id: p.player_id! },
        game,
        injury: injuryBadgeFor(input.injuries, p.player_name),
        seasonRank: rankOf(input.seasonRanks, p),
        monthRank: rankOf(input.monthRanks, p),
      }]
    })
  })
}

const rankIn = (s: BenchedStar, period: BenchPeriod) => Math.min(
  period === 'month' ? UNRANKED : s.seasonRank ?? UNRANKED,
  period === 'season' ? UNRANKED : s.monthRank ?? UNRANKED,
)

export interface BenchedTeam {
  teamId: number
  stars: BenchedStar[]
}

/** The ones good enough to notice, by fantasy team: my team, then the best benched player's team. */
export function starsByTeam(benched: BenchedStar[], top: number, period: BenchPeriod, myTeamId: number | null): BenchedTeam[] {
  const stars = benched.filter(s => rankIn(s, period) <= top).sort((a, b) => rankIn(a, period) - rankIn(b, period))
  const teams = new Map<number, BenchedStar[]>()
  for (const s of stars) teams.set(s.player.team_id, [...(teams.get(s.player.team_id) ?? []), s])
  return [...teams]
    .map(([teamId, own]) => ({ teamId, stars: own }))
    .sort((a, b) => Number(b.teamId === myTeamId) - Number(a.teamId === myTeamId))
}
