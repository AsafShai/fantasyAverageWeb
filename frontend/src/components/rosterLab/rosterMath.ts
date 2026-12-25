import type { CategoryWeights } from '../../utils/categoryWeights'
import type { Player } from '../../types/api'
import {
  categoryZAgainstPool,
  computePlayerRankings,
  effectiveRankingWeights,
  getRawValue,
  DEFAULT_CATEGORIES,
  PERCENTAGE_CATEGORIES,
  type RankingCategory,
} from '../../utils/playerRankings'

export const playerKey = (player: Pick<Player, 'player_id' | 'player_name'>) =>
  player.player_id != null ? `id:${player.player_id}` : `name:${player.player_name}`

/** A player scored the way Player Rankings scores by default (per game, the site's category weights). */
export interface ScoredPlayer {
  key: string
  player: Player
  /** Place among every player with a game in the period, 1 = best. */
  rank: number
  totalZ: number
  zScores: Record<RankingCategory, number>
}

/** Every player with a game in the period, best first. */
export function scorePlayers(
  players: Player[],
  categories: RankingCategory[] = DEFAULT_CATEGORIES,
  reverseCategories: Set<RankingCategory> = new Set(),
  savedWeights: CategoryWeights = {},
): ScoredPlayer[] {
  const pool = players.filter(p => p.has_data !== false && p.stats.gp > 0)
  const weights = effectiveRankingWeights(categories, savedWeights)
  const ranked = computePlayerRankings(
    pool, { calcMode: 'per_game', minGp: 0, minMin: 0, position: null, weights }, categories, reverseCategories,
  )
  const referencePool = ranked.map(r => r.player)
  const inPool = new Set(referencePool.map(playerKey))
  // Past the top-300 cut: scored against the same pool, so the numbers compare.
  const rest = pool.filter(p => !inPool.has(playerKey(p))).map(player => {
    const zScores = categoryZAgainstPool(player, referencePool, 'per_game', categories, reverseCategories)
    const totalZ = categories.reduce((sum, cat) => sum + zScores[cat] * weights[cat], 0) / categories.length
    return { player, zScores, totalZ }
  })
  return [...ranked, ...rest]
    .sort((a, b) => b.totalZ - a.totalZ)
    .map((r, i) => ({ key: playerKey(r.player), player: r.player, rank: i + 1, totalZ: r.totalZ, zScores: r.zScores }))
}

/** One side of the comparison: a fantasy team's roster, with players left out and players added by hand. */
export interface Side {
  teamId: number | null
  /** Keys of listed players that do not count. */
  off: string[]
  /** Keys of players added by hand. */
  added: string[]
}

export const EMPTY_SIDE: Side = { teamId: null, off: [], added: [] }

export interface ResolvedSide {
  /** Everyone shown on the side, the team's roster first, each best first. */
  listed: ScoredPlayer[]
  /** The listed players that count. */
  counted: ScoredPlayer[]
  /** Listed players that were added by hand. */
  addedKeys: Set<string>
  /** Something differs from the team's own roster. */
  changed: boolean
}

export function resolveSide(side: Side, scored: ScoredPlayer[]): ResolvedSide {
  const roster = side.teamId == null
    ? []
    : scored.filter(s => s.player.status === 'ONTEAM' && s.player.team_id === side.teamId)
  const onRoster = new Set(roster.map(s => s.key))
  const byKey = new Map(scored.map(s => [s.key, s]))
  const extra = side.added.flatMap(key => {
    const found = byKey.get(key)
    return found && !onRoster.has(key) ? [found] : []
  })
  const listed = [...roster, ...extra]
  const off = new Set(side.off)
  const counted = listed.filter(s => !off.has(s.key))
  return {
    listed,
    counted,
    addedKeys: new Set(extra.map(s => s.key)),
    changed: extra.length > 0 || counted.length < listed.length,
  }
}

const MAKES_ATTEMPTS: Record<string, ['fgm' | 'ftm', 'fga' | 'fta']> = {
  'FG%': ['fgm', 'fga'],
  'FT%': ['ftm', 'fta'],
}

/** A group's per-game number in a category: its players added up; a percentage is makes over attempts. */
export function groupValue(players: ScoredPlayer[], cat: RankingCategory): number {
  if (players.length === 0) return 0
  if (PERCENTAGE_CATEGORIES.has(cat)) {
    const [makesKey, attemptsKey] = MAKES_ATTEMPTS[cat] ?? MAKES_ATTEMPTS['FG%']
    let makes = 0
    let attempts = 0
    for (const { player } of players) {
      const gp = Math.max(player.stats.gp, 1)
      makes += player.stats[makesKey] / gp
      attempts += player.stats[attemptsKey] / gp
    }
    return attempts > 0 ? makes / attempts : 0
  }
  return players.reduce((sum, { player }) => sum + getRawValue(player, cat, 'per_game'), 0)
}

export interface Trade {
  /** Keys of my players that leave. */
  give: string[]
  /** Keys of players that join. */
  get: string[]
  /** Keys of players left out before the trade that count once it is done. */
  afterOn?: string[]
  /** Keys of players, staying or joining, that do not count once the trade is done. */
  afterOff?: string[]
}

export const NO_TRADE: Trade = { give: [], get: [] }

export interface ResolvedTrade {
  /** The players that leave: only ones that count on the roster. */
  out: ScoredPlayer[]
  /** The players that join: only ones not already counted on the roster. */
  in: ScoredPlayer[]
  /** The roster once the trade is done: the players that count. */
  after: ScoredPlayer[]
  /** Everyone I hold once the trade is done, the players that join first, and whether each counts. */
  held: HeldPlayer[]
}

export interface HeldPlayer {
  player: ScoredPlayer
  joins: boolean
  counted: boolean
  /** Counts unless said otherwise: a player that joins, or one that counted before the trade. */
  countedByDefault: boolean
}

/**
 * `listed` is everyone on my side, counted or not. A player that stays keeps counting, one left out stays out,
 * and a player that joins counts, unless the trade says otherwise.
 */
export function resolveTrade(
  roster: ScoredPlayer[],
  trade: Trade,
  scored: ScoredPlayer[],
  listed: ScoredPlayer[] = roster,
): ResolvedTrade {
  const onRoster = new Set(roster.map(s => s.key))
  const mine = new Set(listed.map(s => s.key))
  const give = new Set(trade.give)
  const on = new Set(trade.afterOn ?? [])
  const off = new Set(trade.afterOff ?? [])
  const byKey = new Map(scored.map(s => [s.key, s]))
  const out = roster.filter(s => give.has(s.key))
  const incoming = trade.get.flatMap(key => {
    const found = byKey.get(key)
    return found && !onRoster.has(key) && !mine.has(key) ? [found] : []
  })
  const kept = listed.filter(s => !(onRoster.has(s.key) && give.has(s.key))).map(player => {
    const countedByDefault = onRoster.has(player.key)
    return { player, joins: false, countedByDefault, counted: countedByDefault ? !off.has(player.key) : on.has(player.key) }
  })
  const joining = incoming.map(player => ({ player, joins: true, countedByDefault: true, counted: !off.has(player.key) }))
  const after = [...kept, ...joining].filter(h => h.counted).map(h => h.player)
  return { out, in: incoming, after, held: [...joining, ...kept] }
}

export interface CategoryEffect {
  cat: RankingCategory
  before: number
  after: number
  /** 1 the roster gets better, -1 worse, 0 it reads the same. */
  change: 1 | 0 | -1
  /** After minus before as the page shows them, in the category's own unit. */
  delta: number
}

/** A roster's number per player: the per-game stats averaged over its players; FG% and FT% stay makes over attempts. */
export function groupAverage(players: ScoredPlayer[], cat: RankingCategory): number {
  if (PERCENTAGE_CATEGORIES.has(cat) || players.length === 0) return groupValue(players, cat)
  return groupValue(players, cat) / players.length
}

/** How a roster's counting stats are read: averaged over its players, or added up. */
export type EffectMode = 'average' | 'total'

/** Decimals a counting stat is shown with in each mode. */
export const MODE_DECIMALS: Record<EffectMode, number> = { average: 2, total: 1 }

/** What a trade does to a roster, category by category: per player, or the roster's players added up. */
export function tradeEffect(
  roster: ScoredPlayer[],
  resolved: ResolvedTrade,
  categories: RankingCategory[] = DEFAULT_CATEGORIES,
  reverseCategories: Set<RankingCategory> = new Set(),
  mode: EffectMode = 'average',
): CategoryEffect[] {
  const read = mode === 'total' ? groupValue : groupAverage
  return categories.map(cat => {
    const before = read(roster, cat)
    const after = read(resolved.after, cat)
    // The same when the two numbers read the same on the page (a tenth of a point for a percentage).
    const steps = PERCENTAGE_CATEGORIES.has(cat) ? 1000 : 10 ** MODE_DECIMALS[mode]
    const diff = Math.round(after * steps) - Math.round(before * steps)
    const better = reverseCategories.has(cat) ? -diff : diff
    // The change is the gap between the two numbers as shown, so the three always add up on the page.
    return { cat, before, after, change: better > 0 ? 1 : better < 0 ? -1 : 0, delta: diff / steps }
  })
}
