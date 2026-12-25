import { useSlateRowSort, type SlateSortKey as SortKey } from '../hooks/useSlateRowSort'
import InfoTip from './InfoTip'
import { NbaTeamLogo } from './NbaTeamSelect'
import TeamTraceButton from './TeamTraceButton'
import { METRIC_GLOSSARY } from '../constants/metricGlossary'
import { formatSlateDate, type SlateDay, type SlateTeamRow } from '../utils/slateWindow'
import { ariaSort, SortButton, Table } from '../ui'

interface TeamNightGridProps {
  days: SlateDay[]
  rows: SlateTeamRow[]
  selectedDayIndex: number
  tracedTeam: string | null
  onSelectDay: (index: number) => void
  onToggleTeam: (abbreviation: string) => void
}

const STICKY = {
  team: 'sticky left-0 z-20 w-[62px] min-w-[62px] sm:w-[112px] sm:min-w-[112px]',
  games: 'sticky left-[62px] sm:left-[112px] z-20 w-[28px] min-w-[28px] sm:w-[34px] sm:min-w-[34px]',
  delta: 'sticky left-[90px] sm:left-[146px] z-20 w-[34px] min-w-[34px] sm:w-[40px] sm:min-w-[40px]',
  b2b: 'hidden sm:table-cell sm:sticky sm:left-[186px] sm:z-20 sm:w-[40px] sm:min-w-[40px]',
  next: 'hidden sm:table-cell sm:sticky sm:left-[226px] sm:z-20 sm:w-[62px] sm:min-w-[62px] sm:border-r-2 sm:border-line-strong',
}

/** Full words for the short headings. */
const SPOKEN: Partial<Record<SortKey, string>> = { games: 'Games', delta: 'Games against the average', b2b: 'Back-to-backs', nextIndex: 'Next game' }

function dotLabel(playing: boolean, backToBack: boolean): string {
  return playing ? (backToBack ? 'Plays, second night of a back-to-back' : 'Plays') : 'No game'
}

function deltaLabel(delta: number): string {
  if (delta === 0) return '—'
  return delta > 0 ? `+${delta}` : `${delta}`
}

function deltaTone(delta: number): string {
  if (delta === 0) return 'text-faint'
  return delta > 0 ? 'text-success-strong' : 'text-danger'
}

// bg-gray-200 is not one of the shades index.css remaps for dark mode, so the
// "off" dot needs an explicit dark variant or it renders bright white.
function dotTone(playing: boolean, backToBack: boolean, darkNight: boolean): string {
  if (!playing) return darkNight ? 'border border-line-strong bg-transparent' : 'bg-track-2'
  return backToBack ? 'bg-warning-solid' : 'bg-accent'
}

export default function TeamNightGrid({
  days,
  rows,
  selectedDayIndex,
  tracedTeam,
  onSelectDay,
  onToggleTeam,
}: TeamNightGridProps) {
  const { sorted, sortKey, sortDir, toggleSort } = useSlateRowSort(rows)

  const dirOf = (key: SortKey) => (sortKey === key ? (sortDir > 0 ? 'asc' : 'desc') : null)
  const headTone = (key: SortKey) => (sortKey === key ? 'text-accent-hover' : 'text-muted')

  const sortableHead = (key: SortKey, label: string, sticky: string, tip?: keyof typeof METRIC_GLOSSARY) => (
    <th
      scope="col"
      className={`${sticky} cursor-pointer bg-sunken px-1 py-2 text-center text-4xs uppercase tracking-wide sm:text-3xs ${headTone(key)}`}
      onClick={() => toggleSort(key)}
      aria-sort={ariaSort(dirOf(key))}
    >
      <span className="inline-flex items-center gap-0.5">
        <SortButton dir={dirOf(key)} aria-label={SPOKEN[key]}>
          {label}{dirOf(key) && <span aria-hidden="true">{sortDir > 0 ? ' ▲' : ' ▼'}</span>}
        </SortButton>
        {tip && <InfoTip title={METRIC_GLOSSARY[tip].title} body={METRIC_GLOSSARY[tip].body} />}
      </span>
    </th>
  )

  return (
    <Table aria-label="Games per team and night" size="own" head="own" className="w-full text-xs" boxClassName="max-h-[470px] overflow-auto rounded-lg border border-line">
      <thead className="sticky top-0 z-30 bg-sunken">
        <tr>
          {sortableHead('abbreviation', 'Team', `${STICKY.team} text-left`)}
          {sortableHead('games', 'G', STICKY.games)}
          {sortableHead('delta', 'Δ', STICKY.delta, 'slateDelta')}
          {sortableHead('b2b', 'B2B', STICKY.b2b, 'slateB2B')}
          {sortableHead('nextIndex', 'Next', STICKY.next)}
          {days.map((day, index) => (
            <th
              key={day.date}
              scope="col"
              onClick={() => onSelectDay(index)}
              title={`${formatSlateDate(day.date, { weekday: 'long', month: 'short', day: 'numeric' })} — ${day.slateSize} games`}
              className={`w-[24px] min-w-[24px] cursor-pointer px-1 py-2 text-center text-3xs font-semibold leading-tight sm:w-[28px] sm:min-w-[28px] sm:text-2xs ${
                index === selectedDayIndex ? 'bg-chip-blue text-on-chip-blue' : day.slateSize === 0 ? 'bg-track text-faint' : 'text-muted'
              }`}
            >
              <button
                type="button"
                aria-pressed={index === selectedDayIndex}
                aria-label={`${formatSlateDate(day.date, { weekday: 'long', month: 'short', day: 'numeric' })}, ${day.slateSize} games`}
                className="ui-sort-text"
              >
                {formatSlateDate(day.date, { weekday: 'narrow' })}
                <br />
                {formatSlateDate(day.date, { day: 'numeric' })}
              </button>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sorted.map(row => {
          const traced = row.abbreviation === tracedTeam
          const dimmed = tracedTeam !== null && !traced
          const rowTone = traced ? 'bg-tint-blue' : 'bg-surface'
          return (
            <tr key={row.abbreviation} className={`border-b border-line-soft last:border-0 ${dimmed ? 'opacity-60' : ''}`}>
              <th scope="row" className={`${STICKY.team} ${rowTone} px-1 py-1 text-left font-normal`}>
                <span className="inline-flex max-w-full items-center gap-0.5 sm:gap-1" title={row.teamName}>
                  <NbaTeamLogo abbr={row.abbreviation} size={16} />
                  <span className="hidden min-w-0 truncate text-3xs font-semibold text-ink-2 sm:inline">{row.teamName}</span>
                  <TeamTraceButton abbreviation={row.abbreviation} traced={traced} onToggle={onToggleTeam} />
                </span>
              </th>
              <td className={`${STICKY.games} ${rowTone} px-1 py-1 text-center font-bold tabular-nums text-ink-2`}>{row.games}</td>
              <td className={`${STICKY.delta} ${rowTone} px-1 py-1 text-center font-bold tabular-nums ${deltaTone(row.delta)}`}>
                {deltaLabel(row.delta)}
              </td>
              <td className={`${STICKY.b2b} ${rowTone} px-1 py-1 text-center tabular-nums text-ink-4`}>{row.b2b}</td>
              <td className={`${STICKY.next} ${rowTone} px-1 py-1 text-center text-3xs text-muted`}>
                {row.nextIndex < 0 ? '—' : formatSlateDate(days[row.nextIndex].date, { weekday: 'short', day: 'numeric' })}
              </td>
              {row.plays.map((playing, index) => (
                <td
                  key={days[index].date}
                  className={`w-[24px] min-w-[24px] px-1 py-1.5 text-center sm:w-[28px] sm:min-w-[28px] ${index === selectedDayIndex ? 'bg-tint-blue' : ''}`}
                >
                  <span
                    role="img"
                    aria-label={dotLabel(playing, playing && index > 0 && row.plays[index - 1])}
                    className={`inline-block h-[14px] w-[14px] rounded-[3px] sm:h-[16px] sm:w-[16px] ${dotTone(
                      playing,
                      playing && index > 0 && row.plays[index - 1],
                      days[index].slateSize === 0
                    )}`}
                  />
                </td>
              ))}
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}
