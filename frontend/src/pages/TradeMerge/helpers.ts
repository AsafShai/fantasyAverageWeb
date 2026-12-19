import type { TimePeriod } from '../../types/api'
import { CATEGORY_LABELS, effectiveRankingWeights, weightsDifferFromEven, type RankingCategory } from '../../utils/playerRankings'
import type { ScoredPlayer } from '../../components/rosterLab/rosterMath'
import { useMyTeam } from '../../context/MyTeamContext'
import { FA, type LaneId } from './dealModel'
import { useTM } from './context'

export const PERIODS: { value: TimePeriod; label: string; short: string; long: string }[] = [
  { value: 'season', label: 'Season', short: 'Season', long: 'Season' },
  { value: 'last_30', label: 'Last 30', short: 'L30', long: 'Last 30 days' },
  { value: 'last_15', label: 'Last 15', short: 'L15', long: 'Last 15 days' },
  { value: 'last_7', label: 'Last 7', short: 'L7', long: 'Last 7 days' },
]

export const WEIGHTS_NOTE = 'These sliders apply to this Trade Analyzer only. Player Rankings keeps its own weights. Rank, Z and the categories won and lost on this page follow them. Set a category to 0, or tap punt, to punt it.'

/** The Weights chip's word: Even, Punt BLK, or Adjusted. */
export function useWeightsState() {
  const { data, weights } = useTM()
  const categories = data.categories
  const effective = effectiveRankingWeights(categories, weights)
  const adjusted = weightsDifferFromEven(categories, effective)
  const changed = categories.filter(c => (effective[c] ?? 1) !== 1)
  const punts = changed.filter(c => effective[c] === 0)
  const others = changed.filter(c => effective[c] !== 0)
  const label = (cat: RankingCategory) => CATEGORY_LABELS[cat] ?? cat
  const text = !changed.length ? 'Even' : !others.length && punts.length <= 2 ? `Punt ${punts.map(label).join(', ')}` : 'Adjusted'
  const short = !changed.length ? 'Weights' : !others.length ? (punts.length === 1 ? `Punt ${label(punts[0])}` : `${punts.length} punts`) : 'Adjusted'
  const summary = !changed.length
    ? 'even'
    : changed.slice(0, 3).map(c => (effective[c] === 0 ? `${label(c)} punt` : `${label(c)} ${effective[c].toFixed(1)}`)).join(' · ') + (changed.length > 3 ? ` · +${changed.length - 3}` : '')
  return { categories, effective, adjusted, text, short, summary }
}

/** Players matching a typed name (or an NBA team code), best Z first. 0-GP players stay searchable. */
export function matchPlayers(pool: ScoredPlayer[], query: string, totalZ: (s: ScoredPlayer) => number): ScoredPlayer[] {
  const q = query.trim().toLowerCase()
  return pool
    .filter(s => !q || s.player.player_name.toLowerCase().includes(q) || s.player.pro_team.toLowerCase() === q)
    .sort((a, b) => {
      const idle = (s: ScoredPlayer) => (s.rank === 0 ? 1 : 0)
      return idle(a) - idle(b) || totalZ(b) - totalZ(a)
    })
}

/** Team ids with My team first when it is in the list; otherwise the given order. */
export function orderLaneIds(ids: number[], myTeamId: number | null): number[] {
  if (myTeamId == null || !ids.includes(myTeamId) || ids[0] === myTeamId) return ids
  return [myTeamId, ...ids.filter(id => id !== myTeamId)]
}

/** Destination ids with My team first among fantasy teams; Waivers stays last. */
export function orderDestinations(ids: LaneId[], myTeamId: number | null): LaneId[] {
  const teams = orderLaneIds(ids.filter(id => id !== FA), myTeamId)
  return ids.includes(FA) ? [...teams, FA] : teams
}

/** Lanes on the deal: My team first when it is in, then the other teams, then Free agents. */
export function useLanes(): LaneId[] {
  const { deal } = useTM()
  const { myTeamId } = useMyTeam()
  const fa = deal.faIn || deal.moves.some(m => m.from === FA)
  return [...orderLaneIds(deal.teams, myTeamId), ...(fa ? [FA] : [])]
}
