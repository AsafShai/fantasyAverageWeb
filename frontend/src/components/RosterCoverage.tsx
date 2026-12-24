import { useEffect, useMemo, useState } from 'react'
import { useGetAllPlayersQuery, useGetScheduleQuery } from '../store/api/fantasyApi'
import type { Player, ScheduleCalendarDay } from '../types/api'
import ErrorMessage from './ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import { RosterCoverageBar } from './RosterCoverageBar'
import { rosterDayCoverage, teamsPlayingOnDate } from '../utils/rosterCoverage'
import { firstScheduleDay, formatSlateDate, opponentsByTeamDate } from '../utils/slateWindow'
import { SCHEDULE_HORIZONS, type ScheduleHorizon } from './PlayerWeekColumns'
import { Card, Heading, Toggle, Button, Loading, Skeleton } from '../ui'
import { B2B_FILL } from '../ui/tones'

interface RosterCoverageProps {
  players: Player[]
  teamId: number
  horizon: ScheduleHorizon
  onHorizonChange: (horizon: ScheduleHorizon) => void
  onSelectDate?: (date: string) => void
  onActiveDate?: (date: string) => void
  /** When set to a date in the visible window, highlights that column (e.g. roster Schedule day picker). */
  externalSelectedDate?: string | null
  /** Skip card shell when nested in a collapsible. */
  embedded?: boolean
}

function daySurface(day: ScheduleCalendarDay): string {
  return day.slate_size > 0 ? 'bg-surface text-ink-2' : 'bg-sunken text-muted'
}

function slateTone(day: ScheduleCalendarDay): string {
  if (day.slate_size >= 12) return 'bg-chip-blue text-title-blue'
  if (day.high_volume) return 'bg-tint-blue text-on-chip-blue'
  if (day.slate_size > 0) return 'bg-sunken-2 text-ink-3'
  return 'bg-sunken-2 text-muted'
}

export default function RosterCoverage({
  players,
  teamId,
  horizon,
  onHorizonChange,
  onSelectDate,
  onActiveDate,
  externalSelectedDate,
  embedded = false,
}: RosterCoverageProps) {
  const { data: schedule, isLoading, error } = useGetScheduleQuery()
  const { data: allPlayerData } = useGetAllPlayersQuery({ limit: 500 }, { skip: players.length > 0 })
  const [selectedDate, setSelectedDate] = useState('')

  const days = useMemo(() => schedule?.calendar_days ?? [], [schedule])
  const roster = useMemo(() => {
    if (players.length > 0) return players
    return (allPlayerData?.players ?? []).filter(player => player.status === 'ONTEAM' && player.team_id === teamId)
  }, [allPlayerData, players, teamId])
  const startDate = useMemo(() => firstScheduleDay(days), [days])
  const visibleDays = useMemo(() => {
    if (!startDate) return []
    const startIndex = days.findIndex(day => day.date === startDate)
    return days.slice(startIndex, startIndex + horizon)
  }, [days, horizon, startDate])

  const opponents = useMemo(
    () => (schedule ? opponentsByTeamDate(schedule) : new Map<string, string>()),
    [schedule],
  )
  const coverage = useMemo(
    () =>
      visibleDays.map((day) => {
        const playingTeams = teamsPlayingOnDate(schedule, day.date)
        const { count, b2bCount } = rosterDayCoverage(roster, playingTeams, day.date, opponents)
        return { day, count, b2bCount }
      }),
    [roster, schedule, visibleDays, opponents],
  )

  const activeDate = visibleDays.some(day => day.date === selectedDate) ? selectedDate : visibleDays[0]?.date ?? ''

  useEffect(() => {
    if (!externalSelectedDate || !visibleDays.some(d => d.date === externalSelectedDate)) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing; syncs state to a changed input, refactor separately
    setSelectedDate(externalSelectedDate)
  }, [externalSelectedDate, visibleDays])

  useEffect(() => {
    if (activeDate) onActiveDate?.(activeDate)
  }, [activeDate, onActiveDate])

  if (isLoading) {
    return embedded
      ? <Loading className="h-[350px]"><h2>Roster coverage</h2><Skeleton className="mt-20 h-56 w-full" /></Loading>
      : <Card look="soft" className="p-6"><Loading><Skeleton className="h-80 w-full" /></Loading></Card>
  }
  if (error) return <ErrorMessage message={getErrorMessage(error, 'Failed to load schedule coverage')} />
  if (!schedule || !visibleDays.length) return null

  const shell = embedded ? 'mr-desk-cov' : 'rounded-lg bg-surface p-4 shadow sm:p-6'

  return (
    <div className={shell}>
      <div className={`flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between ${embedded ? 'pb-4' : 'border-b border-line-soft pb-4'}`}>
        <div>
          {embedded ? <h2>Roster coverage</h2> : (
            <Heading className="sm:text-2xl">Roster coverage</Heading>
          )}
          <p className="mt-1 text-xs text-muted sm:hidden">
            Blue bar = players with a game; orange at bottom = players on B2B.
          </p>
          <p className="mt-1 hidden text-xs text-muted sm:block">
            Blue bar = rostered players with a game; orange at the bottom = players on B2B (count under each day).
          </p>
        </div>
        <div className="flex rounded-lg border border-line p-1 text-xs">
          {SCHEDULE_HORIZONS.map(value => (
            <Toggle
              on={horizon === value}
              look="tabs"
              key={value}
              onClick={() => onHorizonChange(value)}
              className="px-4 py-3 sm:px-3 sm:py-2"
            >
              {value} days
            </Toggle>
          ))}
        </div>
      </div>

      <div className="mr-desk-cov-days mt-4 flex gap-2 overflow-x-auto pb-2">
        {coverage.map(({ day, count, b2bCount }) => (
          <Button variant="plain" size="bare"
            key={day.date}
            onClick={() => {
              setSelectedDate(day.date)
              onSelectDate?.(day.date)
            }}
            className={`w-16 min-w-16 shrink-0 rounded-lg px-1.5 py-2 text-center leading-none transition-shadow ${daySurface(day)} ${activeDate === day.date ? 'border-[3px] border-accent-hover shadow-sm' : 'border-2 border-line'}`}
            aria-pressed={activeDate === day.date}
            aria-label={`${formatSlateDate(day.date, { weekday: 'short', month: 'short', day: 'numeric' })}: ${count} of ${roster.length} rostered players have an NBA game${b2bCount ? `, ${b2bCount} on a back-to-back` : ''}; ${day.slate_size} NBA games on the slate`}
          >
            <div className="text-3xs font-semibold uppercase leading-none">{formatSlateDate(day.date, { weekday: 'short' })}</div>
            <div className="text-xs leading-none">{formatSlateDate(day.date, { month: 'short', day: 'numeric' })}</div>
            <div className="mr-desk-cov-track" aria-hidden="true">
              <RosterCoverageBar rosterSize={roster.length} count={count} b2bCount={b2bCount} />
            </div>
            <div className="mt-2 flex items-baseline justify-center gap-1 leading-none">
              <span className="text-lg font-bold">{count}</span>
              <span className="text-4xs font-semibold uppercase">of {roster.length}</span>
            </div>
            <div className="mt-1 text-4xs leading-none">rostered</div>
            {b2bCount > 0 ? (
              <div className="mt-0.5 text-4xs font-medium leading-tight text-on-chip-orange/85">
                {b2bCount} players on B2B
              </div>
            ) : null}
            <div className={`mt-1 rounded-md px-1 py-1 text-4xs font-medium leading-tight ${slateTone(day)}`}>{day.slate_size} NBA games</div>
          </Button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
        <span><span className="mr-1 inline-block h-3 w-3 rounded-sm bg-accent align-[-2px]" />Players with a game</span>
        <span>
          <span className={`mr-1 inline-block h-3 w-3 rounded-sm align-[-2px] ${B2B_FILL}`} />
          Players on B2B
        </span>
        <span><span className="mr-1 inline-block h-3 w-3 rounded-sm bg-chip-blue align-[-2px]" />Slate label = total NBA games</span>
      </div>
    </div>
  )
}
