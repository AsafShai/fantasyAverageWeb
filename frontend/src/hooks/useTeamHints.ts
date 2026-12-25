import { useFollowedWeights } from './useCategoryWeights'
import { useCallback, useMemo } from 'react'
import {
  useGetAllPlayersQuery,
  useGetLeagueSummaryQuery,
  useGetNbaTeamsListQuery,
  useGetTeamDetailQuery,
  useGetTeamRosterDayQuery,
  useGetTodayHubQuery,
} from '../store/api/fantasyApi'
import type { PaceContext } from '../utils/slotProjection'
import type { RosterDay, TeamDetail } from '../types/api'
import { buildInjurySourceByPlayerName, buildInjuryStatusByPlayerName } from '../utils/playerInjury'
import { useInjuryBadges } from './useInjuryBadges'
import { buildTeamHints } from '../utils/teamHints/buildTeamHints'
import { buildRankLookups } from '../utils/teamHints/ranks'
import type { TeamHint } from '../utils/teamHints/types'
import { usePersistedState } from './usePersistedState'

function dismissStorageKey(teamId: number, slateDate: string | null | undefined): string {
  return `managerHints.dismissed.${teamId}.${slateDate ?? 'unknown'}`
}

export interface UseTeamHintsOptions {
  /** Reuse team detail already loaded on the team page (roster slots, positions). */
  teamDetail?: TeamDetail | null
  /** When set, skips a separate today-hub fetch for roster-day date. */
  rosterDay?: RosterDay | null
  slateDate?: string | null
  includeSchedule?: boolean
  /** When set, avoids a league-summary fetch for slot-usage hints. */
  slotPace?: PaceContext
}

export function useTeamHints(teamId: number | null, options?: UseTeamHintsOptions) {
  const includeSchedule = options?.includeSchedule !== false
  const teamDetailFromParent = options?.teamDetail

  const { data: teamDetailFetched, isLoading: teamLoading, isFetching: teamFetching, error: teamError } =
    useGetTeamDetailQuery({ teamId: teamId ?? 0 }, { skip: teamId == null || !!teamDetailFromParent })
  const teamDetail = teamDetailFromParent ?? teamDetailFetched

  const { data: seasonPool, isLoading: seasonLoading } = useGetAllPlayersQuery(
    { page: 1, limit: 1200, time_period: 'season' },
    { skip: teamId == null },
  )
  const { data: last15Pool, isLoading: last15Loading } = useGetAllPlayersQuery(
    { page: 1, limit: 1200, time_period: 'last_15' },
    { skip: teamId == null },
  )
  const { data: nbaTeams } = useGetNbaTeamsListQuery(undefined, { skip: teamId == null })
  const { data: leagueSummary } = useGetLeagueSummaryQuery(undefined, {
    skip: teamId == null || options?.slotPace != null,
  })
  const slotPace = useMemo((): PaceContext | undefined => {
    if (options?.slotPace) return options.slotPace
    if (leagueSummary == null) return undefined
    return {
      avgPace: leagueSummary.nba_avg_pace,
      gameDaysLeft: leagueSummary.nba_game_days_left,
      gameDaysElapsed: leagueSummary.nba_game_days_elapsed,
    }
  }, [options?.slotPace, leagueSummary])

  const { data: todayHub } = useGetTodayHubQuery(undefined, {
    skip: teamId == null || !includeSchedule || options?.slateDate != null,
  })
  const slateDate = options?.slateDate ?? todayHub?.slate_date ?? null

  // The shared injury rule for the slate's day (report, else ESPN); none for a past day.
  const injuryBadges = useInjuryBadges(teamId == null ? null : slateDate)
  const injuryStatusByPlayerName = useMemo(() => buildInjuryStatusByPlayerName(injuryBadges.values()), [injuryBadges])
  const injurySourceByPlayerName = useMemo(() => buildInjurySourceByPlayerName(injuryBadges.values()), [injuryBadges])
  const injuryStatusesKnown = injuryBadges.size > 0

  const { data: rosterDayFetched } = useGetTeamRosterDayQuery(
    { teamId: teamId ?? 0, ...(slateDate ? { date: slateDate } : {}) },
    {
      skip:
        teamId == null ||
        !includeSchedule ||
        !slateDate ||
        options?.rosterDay !== undefined,
    },
  )
  const rosterDay = options?.rosterDay !== undefined ? options.rosterDay : rosterDayFetched

  const [dismissedIds, setDismissedIds] = usePersistedState<string[]>(
    teamId != null ? dismissStorageKey(teamId, slateDate) : 'managerHints.dismissed.none',
    [],
  )
  const dismissedSet = useMemo(() => new Set(dismissedIds), [dismissedIds])

  const weights = useFollowedWeights()
  const ranks = useMemo(() => {
    if (!seasonPool?.players?.length || !last15Pool?.players?.length) return null
    return buildRankLookups(seasonPool.players, last15Pool.players, seasonPool, weights)
  }, [seasonPool, last15Pool, weights])

  const last15GpByPlayerId = useMemo(() => {
    const map = new Map<number, number>()
    for (const p of last15Pool?.players ?? []) {
      if (p.player_id != null) map.set(p.player_id, p.stats?.gp ?? 0)
    }
    return map
  }, [last15Pool])

  const hintsResult = useMemo(() => {
    if (!teamDetail || !ranks) return null
    return buildTeamHints(
      {
        teamDetail,
        ranks,
        last15GpByPlayerId,
        rosterDay: rosterDay ?? null,
        injuryStatusByPlayerName,
        injurySourceByPlayerName,
        injuryStatusesKnown,
        nbaTeams,
        slotPace,
      },
      dismissedSet,
    )
  }, [teamDetail, ranks, last15GpByPlayerId, rosterDay, dismissedSet, injuryStatusByPlayerName, injurySourceByPlayerName, injuryStatusesKnown, nbaTeams, slotPace])

  const dismiss = useCallback(
    (hint: TeamHint) => {
      setDismissedIds((prev) => (prev.includes(hint.id) ? prev : [...prev, hint.id]))
    },
    [setDismissedIds],
  )

  const waitingOnTeam = teamId != null && !teamDetailFromParent && teamLoading
  const isLoading =
    teamId != null && (waitingOnTeam || seasonLoading || last15Loading)
  const isReady = teamId != null && !!hintsResult && !isLoading

  return {
    teamId,
    teamName: teamDetail?.team.team_name ?? null,
    isLoading,
    isFetching: teamFetching,
    isReady,
    error: teamError,
    visible: hintsResult?.visible ?? [],
    hidden: hintsResult?.hidden ?? [],
    allCount: hintsResult?.all.length ?? 0,
    dismiss,
    showMore: (hintsResult?.hidden.length ?? 0) > 0,
    hiddenCount: hintsResult?.hidden.length ?? 0,
    expandAll: hintsResult ? [...hintsResult.visible, ...hintsResult.hidden] : [],
  }
}
