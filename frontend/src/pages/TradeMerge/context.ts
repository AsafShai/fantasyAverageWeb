import type { PageWeights } from '../../hooks/useCategoryWeights'
import { createContext, useContext, type Dispatch, type SetStateAction } from 'react'
import type { CustomDateRange, Player, TimePeriod } from '../../types/api'
import type { RankingCategory } from '../../utils/playerRankings'
import type { ScoredPlayer } from '../../components/rosterLab/rosterMath'
import type { Deal, LaneId } from './dealModel'
import type { ImpactMode, TeamCounts } from './analysis'
import type { TradeMergeData } from './useTradeMergeData'

export type Lens = 'players' | 'compare' | 'roster'
export type CompareView = 'averages' | 'totals'

export interface TradeMergeContext {
  data: TradeMergeData
  phone: boolean
  deal: Deal
  setDeal: (update: (deal: Deal) => Deal) => void
  timePeriod: TimePeriod
  setTimePeriod: (period: TimePeriod) => void
  customRange: CustomDateRange | null
  periodLabel: string
  weights: Record<RankingCategory, number>
  /** This page's own weights and its way back to the site's. */
  pageWeights: PageWeights
  counts: Record<string, TeamCounts>
  setCounts: Dispatch<SetStateAction<Record<string, TeamCounts>>>
  lens: Lens
  setLens: (lens: Lens) => void
  focus: number | null
  setFocus: (id: number) => void
  mode: ImpactMode
  setMode: (mode: ImpactMode) => void
  compareView: CompareView
  setCompareView: (view: CompareView) => void
  compareContext: boolean
  setCompareContext: (on: boolean) => void
  whoOpen: boolean
  setWhoOpen: (open: boolean) => void
  /** Name of a lane: a team, or Free agents / Waivers. */
  laneName: (id: LaneId, asDestination?: boolean) => string
  /** The player behind a key, with or without stats in the period. */
  playerOf: (key: string) => Player | undefined
  scoredOf: (key: string) => ScoredPlayer | undefined
  clear: () => void
}

export const TradeMergeCtx = createContext<TradeMergeContext | null>(null)

export function useTM(): TradeMergeContext {
  const ctx = useContext(TradeMergeCtx)
  if (!ctx) throw new Error('useTM outside the Trade Analyzer')
  return ctx
}
