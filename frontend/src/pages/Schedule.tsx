import { useMemo, useState } from 'react'
import InfoTip from '../components/InfoTip'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import SlateCalendar from '../components/SlateCalendar'
import { useGetScheduleQuery } from '../store/api/fantasyApi'
import { METRIC_GLOSSARY } from '../constants/metricGlossary'
import { getErrorMessage } from '../utils/errorMessage'
import { easternToday, formatSlateDate, scheduleGrainColumnKey, weekStart } from '../utils/slateWindow'
import { useMobileRedesign } from '../mobile/flag'
import MobileSchedule from '../mobile/nba/MobileSchedule'
import { Heading, Card, Toggle, Notice, Table } from '../ui'

const MONTHS = ['October', 'November', 'December', 'January', 'February', 'March', 'April']

type Grain = 'months' | 'weeks'

/** 0 = no games, 1 = low, 2 = mid, 3 = high. */
function heatLevel(value: number, min: number, max: number): 0 | 1 | 2 | 3 {
  if (value === 0) return 0
  if (max === min) return 2
  const ratio = (value - min) / (max - min)
  if (ratio >= 0.75) return 3
  if (ratio >= 0.35) return 2
  return 1
}

const HEAT_CLASS = ['bg-sunken text-faint', 'bg-surface text-ink-3', 'bg-tint-blue text-on-chip-blue', 'bg-chip-blue text-title-blue']

function heatClass(value: number, min: number, max: number): string {
  return HEAT_CLASS[heatLevel(value, min, max)]
}

function MetricHeader({ label, metric }: { label: string; metric: keyof typeof METRIC_GLOSSARY }) {
  const info = METRIC_GLOSSARY[metric]
  return (
    <span className="inline-flex items-center gap-1">
      {label}
      <InfoTip title={info.title} body={info.body} formula={'formula' in info ? info.formula : undefined} />
    </span>
  )
}

export default function Schedule() {
  const { data, isLoading, error } = useGetScheduleQuery()
  const [grain, setGrain] = useState<Grain>('months')
  const mobileRedesign = useMobileRedesign()

  const weeks = useMemo(() => {
    const starts = new Set<string>()
    for (const day of data?.calendar_days ?? []) {
      if (day.slate_size > 0) starts.add(weekStart(day.date))
    }
    return [...starts].sort()
  }, [data])

  const weeklyGames = useMemo(() => {
    const byTeam = new Map<number, Record<string, number>>()
    for (const team of data?.teams ?? []) {
      const counts: Record<string, number> = {}
      for (const game of team.games) {
        const key = weekStart(game.date)
        counts[key] = (counts[key] ?? 0) + 1
      }
      byTeam.set(team.team_id, counts)
    }
    return byTeam
  }, [data])

  const columns = grain === 'months' ? MONTHS : weeks
  const currentColumn = scheduleGrainColumnKey(grain, easternToday())
  const isNowColumn = (column: string) => column === currentColumn
  const nowHeaderClass = 'bg-chip-blue text-on-chip-blue font-semibold'
  const nowCellClass = 'bg-tint-blue'
  const cellValues = useMemo(() => {
    if (!data) return []
    return data.teams.flatMap(team =>
      grain === 'months'
        ? MONTHS.map(month => team.monthly_games[month] ?? 0)
        : weeks.map(week => weeklyGames.get(team.team_id)?.[week] ?? 0)
    )
  }, [data, grain, weeklyGames, weeks])

  const minCell = cellValues.length ? Math.min(...cellValues) : 0
  const maxCell = cellValues.length ? Math.max(...cellValues) : 0

  if (isLoading) return <LoadingSpinner />
  if (error) return <ErrorMessage message={getErrorMessage(error, 'Failed to load NBA schedule')} />
  if (!data) return null

  if (mobileRedesign) {
    return (
      <MobileSchedule
        data={data}
        grain={grain}
        onGrain={setGrain}
        columns={columns}
        valueFor={(team, column) => grain === 'months' ? team.monthly_games[column] ?? 0 : weeklyGames.get(team.team_id)?.[column] ?? 0}
        heatLevel={value => heatLevel(value, minCell, maxCell)}
      />
    )
  }

  const scheduleGap = data.published_games_min > 0 && data.published_games_min < 82

  return (
    <div className="mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8">
      <div className="mb-6">
        <Heading as="h1" size="hero" brand>Season schedule</Heading>
        <p className="mt-2 max-w-3xl text-ink-4">A full-season NBA schedule through a fantasy lens: density, rest, back-to-backs, and where each team’s games land by month.</p>
      </div>

      {scheduleGap && (
        <Notice tone="info" className="mb-6 rounded-lg py-3">
          <span className="font-semibold">{data.published_games_min} games are published per team right now.</span>{' '}
          Two slots are held for the NBA Cup knockout round and are filled around mid-December; this is expected, not missing data.
        </Notice>
      )}

      <SlateCalendar schedule={data} />

      <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-muted">
        <span className="font-medium text-ink-3">Season {data.season}</span>
        <span>·</span>
        <span>Blue cells show relative {grain === 'months' ? 'month' : 'week'} density.</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-chip-blue" /> higher count</span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-tint-blue ring-1 ring-inset ring-link-strong" />
          current {grain === 'months' ? 'month' : 'week'} (US Eastern)
        </span>
        <div className="ml-auto flex rounded-lg border border-line p-1">
          {(['months', 'weeks'] as const).map(value => (
            <Toggle
              on={grain === value}
              look="tabs"
              key={value}
              onClick={() => setGrain(value)}
              className="px-3 py-1.5 capitalize"
            >
              {value}
            </Toggle>
          ))}
        </div>
      </div>

      <Card className="max-h-[70vh] overflow-auto">
        <Table aria-label="Games per team" size="roomy" head="own" box={false} className={`${grain === 'months' ? 'min-w-[980px]' : 'min-w-[1500px]'} w-full`}>
          <thead className="sticky top-0 z-20 bg-sunken text-xs uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="sticky left-0 z-30 border-b border-line bg-sunken text-left">Team</th>
              {columns.map(column => (
                <th
                  scope="col"
                  key={column}
                  className={`border-b border-line text-right whitespace-nowrap ${isNowColumn(column) ? nowHeaderClass : ''}`}
                  aria-current={isNowColumn(column) ? 'date' : undefined}
                >
                  {grain === 'months' ? column : formatSlateDate(column, { month: 'short', day: 'numeric' })}
                </th>
              ))}
              <th scope="col" className="border-b border-line text-right"><MetricHeader label="Total" metric="scheduleTotal" /></th>
              <th scope="col" className="border-b border-line text-right"><MetricHeader label="B2B" metric="scheduleB2B" /></th>
              <th scope="col" className="border-b border-line text-right"><MetricHeader label="High volume" metric="scheduleHighVolume" /></th>
            </tr>
          </thead>
          <tbody>
            {data.teams.map(team => (
              <tr key={team.team_id} className="border-b border-line-soft last:border-0 hover:bg-selected">
                <th scope="row" className="sticky left-0 z-10 whitespace-nowrap border-r border-line-soft bg-surface text-left font-semibold text-ink-2">
                  {team.team_name}
                </th>
                {columns.map(column => {
                  const value = grain === 'months'
                    ? team.monthly_games[column] ?? 0
                    : weeklyGames.get(team.team_id)?.[column] ?? 0
                  return (
                    <td
                      key={column}
                      className={`text-right font-medium ${isNowColumn(column) ? nowCellClass : heatClass(value, minCell, maxCell)}`}
                    >
                      {value}
                    </td>
                  )
                })}
                <td className="text-right font-semibold text-ink-2">{team.total_games}</td>
                <td className="text-right text-ink-3">{team.b2b_count}</td>
                <td className="text-right text-ink-3">{team.high_volume_games}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <p className="mt-3 text-xs text-muted">
        {grain === 'weeks' && 'Weeks start Monday. '}
        High-volume means {data.high_volume_threshold}+ NBA games league-wide on that date. This page reports schedule shape; it does not prescribe roster moves.
      </p>
    </div>
  )
}
