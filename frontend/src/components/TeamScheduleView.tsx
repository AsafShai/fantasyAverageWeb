import { Fragment } from 'react'
import { Link, useNavigate } from 'react-router'
import { useGetScheduleQuery } from '../store/api/fantasyApi'
import { METRIC_GLOSSARY } from '../constants/metricGlossary'
import InfoTip from './InfoTip'
import LoadingSpinner from './LoadingSpinner'
import ErrorMessage from './ErrorMessage'
import { NbaTeamLogo } from './NbaTeamSelect'
import { getErrorMessage } from '../utils/errorMessage'
import type { ScheduleGame, ScheduleTeam } from '../types/api'
import { useTeamScheduleView } from '../hooks/useTeamScheduleView'
import {
  boxScoreHref,
  easternToday,
  formatScheduleDate as formatDate,
  monthKey,
  monthLabel,
  slateLevel,
  type ScheduleRow,
  type ScheduleView,
} from '../utils/teamSchedule'
import { Heading, Toggle, Tray, Notice } from '../ui'
import { SOFT_BLUE_FILL } from '../ui/tones'

interface TeamScheduleViewProps {
  teamId: string
}

const VIEW_LABELS: { value: ScheduleView; label: string }[] = [
  { value: 'results', label: 'Results' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'all', label: 'All' },
]

function slateClass(game: ScheduleGame): string {
  const level = slateLevel(game)
  if (level === 2) return `${SOFT_BLUE_FILL} text-title-blue`
  if (level === 1) return 'bg-chip-blue text-on-chip-blue'
  return 'text-ink-3'
}

function Kpi({ label, value, metric }: { label: string; value: string | number; metric?: keyof typeof METRIC_GLOSSARY }) {
  const info = metric ? METRIC_GLOSSARY[metric] : null
  return (
    <div className="rounded-lg border border-line bg-sunken px-3 py-3">
      <div className="flex items-center gap-1 text-3xs font-semibold uppercase tracking-wide text-muted">
        {label}{info && <InfoTip title={info.title} body={info.body} />}
      </div>
      <div className="mt-1 text-xl font-bold tabular-nums text-ink">{value}</div>
    </div>
  )
}

const TODAY_LINE = 'border-t-2 border-t-focus'

/** Small pill on today's line, at its left end. */
function TodayPill() {
  const today = formatDate(easternToday(), { month: 'short', day: 'numeric' })
  return (
    <span
      data-testid="schedule-today"
      title={`Today, ${today}`}
      className="absolute left-2 top-0 z-[1] -translate-y-1/2 rounded-full bg-accent px-2 py-0.5 text-3xs font-bold uppercase leading-4 tracking-wide text-white shadow-sm"
    >
      Today
    </span>
  )
}

function restLabel(game: ScheduleGame): string {
  return game.rest_days === null ? '—' : game.rest_days === 0 ? '0 · B2B' : `${game.rest_days}d`
}

function ResultMark({ row }: { row: ScheduleRow }) {
  const result = row.result
  if (!result) return <span className="text-faint">—</span>
  return (
    <span className="inline-flex items-center gap-2 tabular-nums">
      <span
        className={`inline-grid h-6 w-6 place-items-center rounded-md text-xs font-bold ${result.won ? 'bg-chip-emerald text-good-strong' : 'bg-chip-rose text-bad-strong'}`}
      >
        {result.won ? 'W' : 'L'}
      </span>
      <span className="font-semibold text-ink">{result.team_score}-{result.opponent_score}</span>
    </span>
  )
}

function resultLabel(row: ScheduleRow): string {
  const { game, result } = row
  const where = game.is_home ? 'vs' : 'at'
  const outcome = result ? `${result.won ? 'Win' : 'Loss'} ${result.team_score}-${result.opponent_score} ` : ''
  return `Box score: ${outcome}${where} ${game.opponent}, ${formatDate(game.date, { month: 'short', day: 'numeric' })}`
}

export default function TeamScheduleView({ teamId }: TeamScheduleViewProps) {
  const { data, isLoading, error } = useGetScheduleQuery()
  const team = data?.teams.find(item => item.team_id === Number(teamId))

  if (isLoading) return <LoadingSpinner />
  if (error) return <ErrorMessage message={getErrorMessage(error, 'Failed to load team schedule')} />
  if (!team) return <p className="text-sm text-muted">Select a team to view its schedule.</p>
  return <ScheduleBody key={team.team_id} team={team} />
}

function ScheduleBody({ team }: { team: ScheduleTeam }) {
  const navigate = useNavigate()
  const [s, scrollRef] = useTeamScheduleView(team)
  const { view, shown, todayIndex } = s
  const showToday = view === 'all' && todayIndex > 0 && todayIndex < shown.length
  const headings = view === 'results'
    ? ['Date', 'Opponent', 'Result', 'Box score']
    : view === 'upcoming'
      ? ['Date', 'Opponent', 'Rest days', 'Slate size']
      : ['Date', 'Opponent', 'Result · rest', 'Box score · slate']
  const empty = view === 'results' ? 'No games played yet.' : view === 'upcoming' ? 'No games left this season.' : 'No games published yet.'

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <NbaTeamLogo abbr={team.abbreviation} size={36} />
          <div>
            <Heading id="nba-team-schedule-heading">{team.team_name} schedule</Heading>
            <p className="text-sm text-muted">
              {s.summary}
            </p>
          </div>
        </div>
        <Tray role="group" aria-label="Show games" className="grid w-full grid-cols-3 gap-1 sm:w-96">
          {VIEW_LABELS.map(option => {
            const on = option.value === view
            return (
              <Toggle
                on={on}
                look="tray"
                key={option.value}
                onClick={() => s.setView(option.value)}
                className="min-h-9 px-2 text-sm font-semibold"
              >
                {option.label} <span className="font-medium text-faint">{s.counts[option.value]}</span>
              </Toggle>
            )
          })}
        </Tray>
      </div>

      {team.total_games < 82 && view !== 'results' && (
        <Notice tone="info" className="mb-4 max-w-md rounded-lg px-3 text-xs">
          <span className="font-semibold">{team.total_games} games are published.</span> Two Cup knockout slots are held for mid-December and will be added when scheduled.
        </Notice>
      )}

      <div className={`mb-5 grid gap-2 ${view === 'upcoming' ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}`}>
        {s.kpis.map(({ label, value, metric }) => <Kpi key={label} label={label} value={value} metric={metric} />)}
      </div>
      {s.resultsFailed && view !== 'upcoming' && (
        <p className="mb-2 text-xs text-muted">Scores could not be loaded; box score links still work.</p>
      )}

      <div ref={scrollRef} data-testid="team-schedule-scroll" className="max-h-[34rem] overflow-auto rounded-lg border border-line">
        <table className="min-w-[650px] w-full table-fixed border-collapse text-sm" aria-label={`${team.team_name} schedule`}>
          <colgroup>
            <col className="w-40 sm:w-1/4" />
            <col className="sm:w-1/4" />
            <col className="w-36 sm:w-1/4" />
            <col className="w-32 sm:w-1/4" />
          </colgroup>
          <thead className="sticky top-0 z-20 bg-sunken text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="border-b border-line px-3 py-3 text-left sm:text-center">{headings[0]}</th>
              <th className="border-b border-line px-3 py-3 text-center">{headings[1]}</th>
              <th className="border-b border-line px-3 py-3 text-right sm:text-center">{headings[2]}</th>
              <th className="border-b border-line px-3 py-3 text-right sm:text-center">{headings[3]}</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-sm text-muted">{empty}</td>
              </tr>
            )}
            {shown.map((row, index) => {
              const { game } = row
              const previous = shown[index - 1]
              const showMonth = !previous || monthKey(previous.game.date) !== monthKey(game.date)
              const href = boxScoreHref(game)
              // Today's line sits on the top edge of the first game still to play (or its month heading).
              const marksToday = showToday && index === todayIndex
              return (
                <Fragment key={game.game_id}>
                  {showMonth && (
                    <tr className={`bg-selected ${marksToday ? TODAY_LINE : ''}`}>
                      <th colSpan={4} className="relative px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-on-chip-blue">
                        {marksToday && <TodayPill />}
                        {monthLabel(game.date)}
                      </th>
                    </tr>
                  )}
                  <tr
                    data-row-index={index}
                    onClick={row.played ? () => navigate(href) : undefined}
                    className={`border-b border-line-soft last:border-0 hover:bg-sunken ${row.played ? 'cursor-pointer' : ''} ${marksToday && !showMonth ? TODAY_LINE : ''}`}
                  >
                    <td className="relative whitespace-nowrap px-3 py-3 text-left text-ink-3 sm:text-center">
                      {marksToday && !showMonth && <TodayPill />}{formatDate(game.date, { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                    <td className="px-3 py-3 font-medium text-ink-2">
                      <span className="flex items-center justify-center gap-2">
                        <span className="w-5 text-xs font-bold text-faint">{game.is_home ? 'vs' : '@'}</span>
                        <NbaTeamLogo abbr={game.opponent_abbreviation} size={22} />
                        <span className="truncate">{game.opponent}</span>
                      </span>
                    </td>
                    {row.played ? (
                      <>
                        <td className="px-3 py-3 text-right sm:text-center"><ResultMark row={row} /></td>
                        <td className="px-3 py-3 text-right sm:text-center">
                          <Link
                            to={href}
                            onClick={event => event.stopPropagation()}
                            aria-label={resultLabel(row)}
                            className="inline-flex items-center gap-1 text-sm font-semibold text-link hover:text-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                          >
                            Box score
                            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3l5 5-5 5" /></svg>
                          </Link>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className={`px-3 py-3 text-right sm:text-center ${game.rest_days === 0 ? 'font-semibold text-bad' : 'text-ink-3'}`}>{restLabel(game)}</td>
                        <td className={`px-3 py-3 text-right sm:text-center font-medium ${slateClass(game)}`}>{game.slate_size}</td>
                      </>
                    )}
                  </tr>
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
