import type { CategoryWeights } from './categoryWeights'
import type { Player, DraftPick } from '../types/api'
import { normalizePlayerName } from './playerName'
import {
  computePlayerRankings,
  scoreAgainstPool,
  partitionByDataAvailability,
  effectiveRankingWeights,
  DEFAULT_CATEGORIES,
  type RankingCategory,
} from './playerRankings'

export type DraftBadge = 'Steal' | 'Solid' | 'Fair' | 'Reach' | 'Bust' | 'INJ' | 'Low GP' | 'DNP'

export interface ScoredPick extends DraftPick {
  gp: number | null
  mpg: number | null
  totalZ: number | null
  valueRank: number | null
  diff: number | null
  badge: DraftBadge
}

export interface TeamGrade {
  team_id: number
  team_name: string
  ratio: number
  hitRate: number
  grade: 'A' | 'B' | 'C' | 'D' | 'F'
}

export interface UnrankedPick {
  player_name: string
  player_id?: number | null
  badge: DraftBadge
  gp: number | null
  pick: number
}

export interface TeamDiff {
  team_id: number
  team_name: string
  avgDiff: number
  totalDiff: number
  n: number
  total: number
  unranked: UnrankedPick[]
}


/** Min games played to enter the season value pool on Draft Report and FA Report. */
export const REPORT_MIN_GP = 10

function badgeFor(diff: number): DraftBadge {
  if (diff >= 25) return 'Steal'
  if (diff >= 10) return 'Solid'
  if (diff > -10) return 'Fair'
  if (diff > -25) return 'Reach'
  return 'Bust'
}

/** Draft picks with no realized games — shown on the board but excluded from value math. */
export function isDnpPick(p: ScoredPick): boolean {
  return p.badge === 'DNP'
}

/** Played some games but below REPORT_MIN_GP — excluded from value math, not a true DNP. */
export function isLowGpPick(p: ScoredPick): boolean {
  return p.badge === 'Low GP'
}

export function isExcludedFromValuePick(p: ScoredPick): boolean {
  return isDnpPick(p) || isLowGpPick(p)
}

export interface SeasonValueEntry {
  valueRank: number
  totalZ: number
  gp: number
}

/** Same inputs the Player Rankings page uses for the # column. */
export interface PlayerRankingsRankOptions {
  categories?: RankingCategory[]
  reverseCategories?: Set<RankingCategory>
  /** Saved Player Rankings weights. Missing categories are filled in at weight 1. */
  weights?: Record<RankingCategory, number>
  minGp?: number
  minMin?: number
}

function computeSeasonValueMaps(allPlayers: Player[], calcMode: 'totals' | 'per_game', minGpForRank: number, savedWeights: CategoryWeights) {
  const weights = effectiveRankingWeights(DEFAULT_CATEGORIES, savedWeights)
  const { available } = partitionByDataAvailability(allPlayers)
  const poolMinGp = Math.max(minGpForRank, 1)
  const ranked = computePlayerRankings(available, { calcMode, minGp: poolMinGp, minMin: 0, position: null, weights })
  const referencePool = ranked.map(r => r.player)
  const zByName = new Map(ranked.map(r => [r.player.player_name, r.totalZ]))
  const qualified = available.filter(p => p.stats.gp >= poolMinGp)
  const fullyRanked = qualified
    .map(p => ({ player: p, totalZ: zByName.get(p.player_name) ?? scoreAgainstPool(p, referencePool, calcMode, weights) }))
    .sort((a, b) => b.totalZ - a.totalZ)
  const rankByName = new Map(fullyRanked.map((r, i) => [r.player.player_name, { rank: i + 1, totalZ: r.totalZ }]))
  const playerByName = new Map(available.map(p => [p.player_name, p]))
  return { rankByName, playerByName, referencePool, calcMode, available }
}

/** FA Report season rank. Fixed 8 categories, not the Player Rankings pool. */
export function buildSeasonValueRankByName(
  allPlayers: Player[],
  calcMode: 'totals' | 'per_game',
  minGpForRank: number = REPORT_MIN_GP,
  weights: CategoryWeights = {},
): Map<string, SeasonValueEntry> {
  const { rankByName, playerByName } = computeSeasonValueMaps(allPlayers, calcMode, minGpForRank, weights)
  const out = new Map<string, SeasonValueEntry>()
  for (const [name, entry] of rankByName) {
    const player = playerByName.get(name)
    if (!player || player.stats.gp < minGpForRank) continue
    out.set(normalizePlayerName(name), {
      valueRank: entry.rank,
      totalZ: entry.totalZ,
      gp: player.stats.gp,
    })
  }
  return out
}

/**
 * Season value ranks numbered the same way as the # column on Player Rankings:
 * `computePlayerRankings` order, using this league's categories, reverse
 * categories, weights, and minimums. Players past that page's top-300 cut are
 * numbered after it, so they still have a value without moving anyone the
 * rankings page lists.
 */
function rankingsValueByName(
  allPlayers: Player[],
  calcMode: 'totals' | 'per_game',
  options: PlayerRankingsRankOptions = {},
) {
  const categories = options.categories?.length ? options.categories : DEFAULT_CATEGORIES
  const reverseCategories = options.reverseCategories ?? new Set<RankingCategory>()
  const weights = effectiveRankingWeights(
    categories,
    options.weights ?? (Object.fromEntries(categories.map(c => [c, 1])) as Record<RankingCategory, number>),
  )
  const minGp = options.minGp ?? 0
  const minMin = options.minMin ?? 0
  const { available } = partitionByDataAvailability(allPlayers)
  const ranked = computePlayerRankings(
    available,
    { calcMode, minGp, minMin, position: null, positions: [], weights },
    categories,
    reverseCategories,
  )
  const rankByName = new Map(ranked.map((r, i) => [r.player.player_name, { rank: i + 1, totalZ: r.totalZ }]))
  const referencePool = ranked.map(r => r.player)
  if (referencePool.length > 0) {
    const outside = available.filter(p =>
      p.stats.gp >= minGp &&
      (p.stats.gp > 0 ? p.stats.minutes / p.stats.gp : 0) >= minMin &&
      !rankByName.has(p.player_name)
    )
    const extra = outside
      .map(p => ({
        player: p,
        totalZ: scoreAgainstPool(p, referencePool, calcMode, weights, categories, reverseCategories),
      }))
      .sort((a, b) => b.totalZ - a.totalZ)
    extra.forEach((r, i) => {
      rankByName.set(r.player.player_name, { rank: ranked.length + i + 1, totalZ: r.totalZ })
    })
  }
  const playerByName = new Map(available.map(p => [p.player_name, p]))
  return { rankByName, playerByName }
}

export function buildScoredPicks(
  picks: DraftPick[],
  allPlayers: Player[],
  calcMode: 'totals' | 'per_game',
  options: PlayerRankingsRankOptions = {},
): ScoredPick[] {
  const { rankByName, playerByName } = rankingsValueByName(allPlayers, calcMode, options)
  // Cached draft responses may predate player_id. Use the full season pool,
  // including unranked players, for photo identity without changing scoring.
  const idsByName = new Map(allPlayers.map(player => [player.player_name, player.player_id]))

  const dnpPick = (pick: DraftPick, gp: number | null): ScoredPick => ({
    ...pick,
    gp,
    mpg: null,
    totalZ: null,
    valueRank: null,
    diff: null,
    badge: 'DNP',
  })

  const lowGpPick = (pick: DraftPick, gp: number): ScoredPick => ({
    ...pick,
    gp,
    mpg: gp > 0 ? (playerByName.get(pick.player_name)!.stats.minutes / gp) : null,
    totalZ: null,
    valueRank: null,
    diff: null,
    badge: 'Low GP',
  })

  return picks.map(draftPick => {
    const pick = { ...draftPick, player_id: draftPick.player_id ?? idsByName.get(draftPick.player_name) ?? null }
    const player = playerByName.get(pick.player_name)
    if (!player) return dnpPick(pick, null)
    // Under 10 GP still sits in the rank pool above, so everyone else's number
    // matches Player Rankings. The pick itself stays Low GP / DNP and is left
    // out of team draft value.
    if (player.stats.gp <= 0) return dnpPick(pick, player.stats.gp)
    if (player.stats.gp < REPORT_MIN_GP) return lowGpPick(pick, player.stats.gp)

    const rankedEntry = rankByName.get(pick.player_name)
    if (rankedEntry) {
      const diff = pick.pick - rankedEntry.rank
      return {
        ...pick,
        gp: player.stats.gp,
        mpg: player.stats.gp > 0 ? player.stats.minutes / player.stats.gp : 0,
        totalZ: rankedEntry.totalZ,
        valueRank: rankedEntry.rank,
        diff,
        badge: badgeFor(diff),
      }
    }

    if (player.stats.gp <= 0) return dnpPick(pick, player.stats.gp)
    return lowGpPick(pick, player.stats.gp)
  })
}

// Rank isn't linear in value: #1 vs #10 is a real talent gap, #100 vs #110 is
// noise. A concave value curve (steep at the top, flat at the bottom) captures
// that. Draft surplus = value gained at the realized rank minus value paid at
// the pick slot, both read off the same curve — so a 20→10 jump outweighs a
// 30→20 jump of equal size, and early accuracy weighs more than late.
// The +OFFSET tames the near-vertical very top of the curve so a 1-rank slip
// on an elite pick (e.g. slot 2 returning #3) reads as roughly neutral, not as
// a bigger loss than a genuine mid-round bust.
const VALUE_EXP = 0.7
const VALUE_OFFSET = 5
function valueScore(rank: number): number {
  return 1 / Math.pow(rank + VALUE_OFFSET, VALUE_EXP)
}

// INJ/DNP picks return null valueRank; an injury isn't a drafting mistake, so
// they contribute zero surplus (neither reward nor penalty).
function pickSurplus(p: ScoredPick): number {
  if (p.valueRank === null) return 0
  return valueScore(p.valueRank) - valueScore(p.pick)
}

// Draft grade blends two absolute signals so a team isn't graded on totals
// alone: the value-efficiency ratio (realized ÷ expected value at their slots,
// 1.0 = par) times a hit-rate factor (share of picks that beat their slot).
// The factor is 1.0 at a 50% hit rate, so a lopsided draft carried by one steal
// grades below a steady one at the same ratio. Grades are generous and floor at
// D — no team is handed an F.
const GRADE_CUTS: [number, TeamGrade['grade']][] = [
  [1.04, 'A'], [0.88, 'B'], [0.76, 'C'],
]
function gradeForScore(score: number): TeamGrade['grade'] {
  for (const [cut, grade] of GRADE_CUTS) if (score >= cut) return grade
  return 'D'
}

export function buildTeamGrades(scoredPicks: ScoredPick[]): TeamGrade[] {
  const byTeam = new Map<number, { team_name: string; picks: ScoredPick[] }>()
  for (const p of scoredPicks) {
    if (!byTeam.has(p.team_id)) byTeam.set(p.team_id, { team_name: p.team_name, picks: [] })
    byTeam.get(p.team_id)!.picks.push(p)
  }

  const teamStats = [...byTeam.entries()].map(([team_id, { team_name, picks }]) => {
    const judged = picks.filter(p => p.valueRank !== null && !isDnpPick(p))
    const realized = judged.reduce((s, p) => s + valueScore(p.valueRank!), 0)
    const expected = judged.reduce((s, p) => s + valueScore(p.pick), 0)
    const ratio = expected > 0 ? realized / expected : 1
    const hitRate = judged.length > 0
      ? judged.filter(p => valueScore(p.valueRank!) > valueScore(p.pick)).length / judged.length
      : 0
    return {
      team_id,
      team_name,
      ratio,
      hitRate,
      score: ratio * (0.75 + 0.5 * hitRate),
    }
  })

  return teamStats
    .sort((a, b) => b.score - a.score)
    .map(t => ({
      team_id: t.team_id,
      team_name: t.team_name,
      ratio: t.ratio,
      hitRate: t.hitRate,
      grade: gradeForScore(t.score),
    }))
}

// Signed diff (pick − value rank) averaged per team: positive = the team's
// picks returned above their draft slot. INJ/DNP picks carry a noisy fallback
// diff, so only judged picks (real valueRank) count. Sorted best surplus first.
// `topN` limits each team to its first N picks (by draft order); null = all.
export function buildTeamDiffRanking(scoredPicks: ScoredPick[], topN: number | null = null): TeamDiff[] {
  if (topN !== null && topN > 0) {
    const sorted = [...scoredPicks].sort((a, b) => a.pick - b.pick)
    const seen = new Map<number, number>()
    scoredPicks = sorted.filter(p => {
      const c = (seen.get(p.team_id) ?? 0) + 1
      seen.set(p.team_id, c)
      return c <= topN
    })
  }
  const byTeam = new Map<number, { team_name: string; diffs: number[]; total: number; unranked: UnrankedPick[] }>()
  for (const p of scoredPicks) {
    if (!byTeam.has(p.team_id)) byTeam.set(p.team_id, { team_name: p.team_name, diffs: [], total: 0, unranked: [] })
    const e = byTeam.get(p.team_id)!
    e.total++
    if (!isExcludedFromValuePick(p) && p.valueRank !== null && p.diff !== null) e.diffs.push(p.diff)
    else e.unranked.push({ player_name: p.player_name, player_id: p.player_id, badge: p.badge, gp: p.gp, pick: p.pick })
  }
  return [...byTeam.entries()]
    .filter(([, { diffs }]) => diffs.length > 0)
    .map(([team_id, { team_name, diffs, total, unranked }]) => {
      const totalDiff = diffs.reduce((s, d) => s + d, 0)
      return {
        team_id,
        team_name,
        avgDiff: totalDiff / diffs.length,
        totalDiff,
        n: diffs.length,
        total,
        unranked: unranked.sort((a, b) => a.pick - b.pick),
      }
    })
    .sort((a, b) => b.avgDiff - a.avgDiff)
}

export function topSteals(scoredPicks: ScoredPick[], limit = 5): ScoredPick[] {
  return scoredPicks
    .filter(p => p.badge === 'Steal' && !isDnpPick(p))
    .sort((a, b) => pickSurplus(b) - pickSurplus(a))
    .slice(0, limit)
}

export function topBusts(scoredPicks: ScoredPick[], limit = 5): ScoredPick[] {
  // Only players who actually played and underperformed their slot are busts.
  // INJ/DNP carry no realized value to judge — an injury is bad luck, not a bad
  // pick — so they're excluded rather than ranked as the "worst" outcomes.
  return scoredPicks
    .filter(p => p.badge === 'Bust' && !isDnpPick(p))
    .sort((a, b) => pickSurplus(a) - pickSurplus(b))
    .slice(0, limit)
}

// Draft board helpers, shared by the desktop page and the phone layout.

export function valueTag(p: ScoredPick): string {
  if (p.valueRank !== null) return `#${p.valueRank}`
  if (p.badge === 'Low GP') return `${p.gp}gp · min ${REPORT_MIN_GP}`
  if (p.badge === 'DNP') return 'DNP'
  return `INJ ${p.gp}gp`
}

export function draftBoardTone(p: ScoredPick): 'above' | 'below' | 'near' | 'unranked' {
  if (p.diff === null) return 'unranked'
  if (p.diff > 8) return 'above'
  if (p.diff < -8) return 'below'
  return 'near'
}

export function buildDraftBoard(picks: ScoredPick[]) {
  const teams = new Map<number, { team_id: number; team_name: string }>()
  const rounds = new Map<number, Map<number, ScoredPick[]>>()
  for (const pick of [...picks].sort((a, b) => a.pick - b.pick)) {
    if (!teams.has(pick.team_id)) teams.set(pick.team_id, { team_id: pick.team_id, team_name: pick.team_name })
    const round = rounds.get(pick.round) ?? new Map<number, ScoredPick[]>()
    const cell = round.get(pick.team_id) ?? []
    cell.push(pick)
    round.set(pick.team_id, cell)
    rounds.set(pick.round, round)
  }
  return {
    teams: [...teams.values()],
    rounds: [...rounds.entries()].sort(([a], [b]) => a - b).map(([number, picksByTeam]) => ({ number, picksByTeam })),
  }
}

// Board heat is noise early on — sample sizes are too small to judge picks.
// Only color once two months of the season have elapsed.
export const HEAT_MIN_SEASON_MONTHS = 2

export function isHeatReady(seasonStart: string | null | undefined, now: Date = new Date()): boolean {
  if (!seasonStart) return false
  const ready = new Date(`${seasonStart}T00:00:00`)
  if (isNaN(ready.getTime())) return false
  ready.setMonth(ready.getMonth() + HEAT_MIN_SEASON_MONTHS)
  return now >= ready
}
