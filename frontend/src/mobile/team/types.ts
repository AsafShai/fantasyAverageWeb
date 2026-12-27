import type { ReactNode } from 'react'
import type {
  CustomDateRange,
  Player,
  PlayerMatchup,
  RosterDay,
  TeamDetail,
  TimePeriod,
} from '../../types/api'
import type { PlayerTableMode } from '../../components/PlayerWeekColumns'
import type { ScheduleHorizon } from '../../components/scheduleHorizons'
import type { WeekScheduleDay } from '../../utils/slateWindow'
import type { TeamRosterStatMeta } from '../../utils/teamRosterStatMeta'
import type { PaceContext } from '../../utils/slotProjection'
import type { ZScoreSource } from '../../components/boxScores/ZScoreBreakdown'

export type TeamTab = 'roster' | 'slots' | 'trades' | 'stats'
export const TEAM_TABS: readonly TeamTab[] = ['roster', 'slots', 'trades', 'stats']

export interface StatColumn {
  key: string
  label: string
}

export type TeamAverage = Record<string, number>

/**
 * Everything the phone Team page needs from TeamDetail. TeamDetail keeps all
 * state (URL params, queries, sorting, Include checkboxes), so desktop and
 * phone show the same data and share links work across both.
 */
export interface MobileTeamDetailProps {
  team: TeamDetail
  teamCount: number
  espnUpdatedAt?: string | null
  share: ReactNode
  perGameCategories: string[]
  categoryNames: Record<string, string>

  tab: TeamTab
  onTab: (tab: TeamTab) => void
  mode: PlayerTableMode
  onMode: (mode: PlayerTableMode) => void

  // Daily
  rosterDay: RosterDay | undefined
  rosterDayFetching: boolean
  rosterDayError: unknown
  rosterDayDate: string
  rosterDayLast: string
  onRosterDate: (date: string) => void
  rosterDayOnlyPlayed: boolean
  onRosterDayOnlyPlayed: (value: boolean) => void
  /** Box Scores' No spoilers (shared setting): Daily shows opponents only. */
  noSpoilers: boolean
  onNoSpoilers: (next: boolean) => void
  /** Matchups by player name (today's, or the coverage day's in Stats mode). */
  matchups: Map<string, PlayerMatchup>
  /** True while the coverage day's matchups are still loading (Stats mode). */
  matchupsPending: boolean

  // Stats
  timePeriod: TimePeriod
  onTimePeriod: (period: TimePeriod) => void
  customRange: CustomDateRange | null
  onCustomRange: (range: CustomDateRange | null) => void
  seasonStart?: string | null
  periodLabel: string
  showAverages: boolean
  onShowAverages: (value: boolean) => void
  statHeatmap: boolean
  onStatHeatmap: (value: boolean) => void
  rosterStatMeta: TeamRosterStatMeta
  isDarkTheme: boolean
  /** Season pool for Daily past-day Z and heatmap. */
  dailyZSource?: ZScoreSource
  dailySeasonPlayers?: Player[]
  formatUsg: (player: Player) => string
  sortBy: string | null
  sortOrder: 'asc' | 'desc'
  onSort: (key: string) => void
  showSortReset: boolean
  onResetSort: () => void
  players: Player[]
  statColumns: StatColumn[]
  formatStat: (value: number, gp: number, isPercentage?: boolean) => string
  isIncluded: (name: string) => boolean
  onToggleIncluded: (name: string) => void
  allIncluded: boolean
  onToggleAll: () => void
  includedCount: number
  teamAverage: TeamAverage

  // Schedule
  weekDays: WeekScheduleDay[]
  horizon: ScheduleHorizon
  onHorizon: (horizon: ScheduleHorizon) => void
  focusDate: string | null
  onFocusDate: (date: string) => void
  opponentOn: (proTeam: string, date: string) => string | undefined
  isBackToBackOn: (proTeam: string, date: string) => boolean
  gamesIn: (proTeam: string) => number
  whoPlays: Player[]
  whoPlaysHeading: string

  // Slots & coverage
  slotPace?: PaceContext
  slotUsageNode: ReactNode
  slotMeta: ReactNode
  coverageDate: string | null
  onCoverageDate: (date: string) => void
}
