import InfoTip from './InfoTip'
import TeamNightGrid from './TeamNightGrid'
import { NbaTeamLogo } from './NbaTeamSelect'
import TeamTraceButton from './TeamTraceButton'
import { METRIC_GLOSSARY } from '../constants/metricGlossary'
import type { ScheduleResponse } from '../types/api'
import { HIGH_VOLUME_GAMES, formatSlateDate } from '../utils/slateWindow'
import { SLATE_PRESETS as PRESETS, useSlateCalendar } from '../hooks/useSlateCalendar'
import { Card, TextInput, Heading, Toggle, Button } from '../ui'
import { PEAK_FILL } from '../ui/tones'

const BAR_AREA_PX = 110

interface SlateCalendarProps {
  schedule: ScheduleResponse
}

export default function SlateCalendar({ schedule }: SlateCalendarProps) {
  const {
    mode, chooseMode, endDate, draftEnd, typeEnd, clearDraft, minEnd, lastDate,
    window, days, rows, dayIndex, selectedDay, setSelectedDayIndex, maxSlate,
    tracedTeam, clearTrace, toggleTeam, tracedNights,
  } = useSlateCalendar(schedule)

  if (!days.length) return null

  return (
    <div className="mb-6 space-y-4">
      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-line p-1 text-xs">
            {PRESETS.map(nights => (
              <Toggle
                on={mode === nights}
                look="tabs"
                key={nights}
                onClick={() => chooseMode(nights)}
                className="px-2.5 py-1.5 sm:px-3 sm:py-2"
              >
                {nights} days
              </Toggle>
            ))}
            <Toggle
              on={mode === 'custom'}
              look="tabs"
              onClick={() => chooseMode('custom')}
              className="px-2.5 py-1.5 sm:px-3 sm:py-2"
            >
              Pick an end date
            </Toggle>
          </div>
          <label
            className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold ${
              mode === 'custom' ? 'bg-sunken-2 text-ink-4' : 'bg-sunken text-faint'
            }`}
          >
            through
            {/* Draft state lets the field hold a half-typed date. A plain
                controlled value snaps back on every incomplete keystroke, and
                remounting it on each change blanked the field mid-pick. */}
            <TextInput
              type="date"
              value={draftEnd ?? endDate}
              min={minEnd}
              max={lastDate}
              disabled={mode !== 'custom'}
              onChange={event => typeEnd(event.target.value)}
              onBlur={clearDraft}
              className="border-line px-1.5 py-1 text-xs font-bold disabled:bg-sunken-2 disabled:text-faint"
            />
          </label>
          {mode !== 'custom' && (
            <span className="text-xs text-faint">choose “Pick an end date” to set your own</span>
          )}
        </div>

        {tracedTeam && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-accent-hover bg-tint-blue px-3 py-2 text-xs font-semibold text-on-chip-blue">
            <span>
              Tracing <span className="font-extrabold">{tracedTeam}</span> — {tracedNights} game{tracedNights === 1 ? '' : 's'} in
              this window, highlighted below
            </span>
            <Button variant="link"
              onClick={clearTrace}
              className="ml-auto rounded-md bg-surface px-2 py-1 text-2xs font-bold text-accent-hover"
            >
              Clear
            </Button>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
          <Heading size="card" className="inline-flex items-center gap-1 sm:text-xl">
            Games per night
            <InfoTip title={METRIC_GLOSSARY.slateSize.title} body={METRIC_GLOSSARY.slateSize.body} />
          </Heading>
          <span className="text-xs text-muted">
            {window.totalGames} games over {days.length} nights · {window.highVolumeNights} night
            {window.highVolumeNights === 1 ? '' : 's'} at {HIGH_VOLUME_GAMES}+ games
            {window.darkNights > 0 &&
              ` · ${window.darkNights} night${window.darkNights === 1 ? '' : 's'} with no games at all`}
          </span>
        </div>

        <div className="relative mt-3">
          <div className="flex gap-[3px] overflow-x-auto pb-1">
            {days.map((day, index) => {
              const playing = tracedTeam
                ? day.matchups.some(m => m.away === tracedTeam || m.home === tracedTeam)
                : null
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDayIndex(index)}
                  aria-pressed={index === dayIndex}
                  title={`${formatSlateDate(day.date, { weekday: 'long', month: 'short', day: 'numeric' })} — ${day.slateSize} game${day.slateSize === 1 ? '' : 's'}`}
                  className="min-w-[34px] flex-1 shrink-0 text-center sm:min-w-[42px]"
                >
                  <span
                    className={`flex flex-col justify-end rounded p-0.5 ${index === dayIndex ? 'bg-chip-blue ring-1 ring-inset ring-accent-hover' : ''}`}
                    style={{ height: `${BAR_AREA_PX}px` }}
                  >
                    <span
                      className={`rounded-t ${day.slateSize >= HIGH_VOLUME_GAMES ? PEAK_FILL : 'bg-accent'} ${
                        playing === false ? 'opacity-20' : ''
                      } ${playing === true ? 'ring-2 ring-inset ring-inverse' : ''}`}
                      style={{ height: `${(day.slateSize / maxSlate) * 100}%` }}
                    />
                    {day.slateSize === 0 && <span className="mx-auto w-1/2 border-t-2 border-dotted border-line-dash" />}
                  </span>
                  <span
                    className={`mt-1 block text-xs font-bold tabular-nums ${
                      day.slateSize === 0 ? 'text-faint' : day.slateSize >= HIGH_VOLUME_GAMES ? 'text-title-blue' : 'text-ink-2'
                    }`}
                  >
                    {day.slateSize}
                  </span>
                  <span className={`block text-4xs leading-tight ${index === dayIndex ? 'font-bold text-accent-hover' : 'text-faint'}`}>
                    {formatSlateDate(day.date, { weekday: 'short' })}
                    <br />
                    {formatSlateDate(day.date, { month: 'numeric', day: 'numeric' })}
                  </span>
                </button>
              )
            })}
          </div>
          {maxSlate >= HIGH_VOLUME_GAMES && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted"
              style={{ top: `${2 + (BAR_AREA_PX - 4) * (1 - HIGH_VOLUME_GAMES / maxSlate)}px` }}
            >
              <span className="absolute right-0 -top-4 bg-surface px-1 text-4xs font-bold text-muted">
                {HIGH_VOLUME_GAMES} games
              </span>
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
          <span><span className="mr-1 inline-block h-3 w-3 rounded-sm bg-accent align-[-2px]" />games that night</span>
          <span><span className={`mr-1 inline-block h-3 w-3 rounded-sm align-[-2px] ${PEAK_FILL}`} />high-volume night ({HIGH_VOLUME_GAMES}+)</span>
          <span><span className="mr-1 inline-block w-3 border-t border-dashed border-muted align-[3px]" />the {HIGH_VOLUME_GAMES}-game line</span>
          <span><span className="mr-1 inline-block w-3 border-t-2 border-dotted border-line-dash align-[3px]" />no games</span>
        </div>

        <div className="mt-4 border-t border-line-soft pt-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <Heading as="h3" size="small">
              {formatSlateDate(selectedDay.date, { weekday: 'long', month: 'short', day: 'numeric' })}
            </Heading>
            <span
              className={`rounded-full px-2 py-0.5 text-3xs font-bold ${
                selectedDay.slateSize >= HIGH_VOLUME_GAMES ? 'bg-chip-amber text-warning-strong' : 'bg-sunken-2 text-ink-4'
              }`}
            >
              {selectedDay.slateSize === 0 ? 'no games' : `${selectedDay.slateSize} games`}
              {selectedDay.slateSize >= HIGH_VOLUME_GAMES && ' · high volume'}
            </span>
            <span className="text-xs text-muted">
              {selectedDay.slateSize === 0
                ? 'every team is off'
                : `${selectedDay.slateSize * 2} of 30 teams active · tap any team to trace it`}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {selectedDay.matchups.map(matchup => (
              <span
                key={`${matchup.away}-${matchup.home}`}
                className="inline-flex items-center gap-1 rounded-lg bg-sunken-2 px-1.5 py-1"
              >
                <span className="inline-flex items-center gap-px">
                  <NbaTeamLogo abbr={matchup.away} size={16} />
                  <TeamTraceButton abbreviation={matchup.away} traced={matchup.away === tracedTeam} onToggle={toggleTeam} />
                </span>
                <span className="text-3xs font-bold text-faint">@</span>
                <span className="ml-1.5 inline-flex items-center gap-px sm:ml-2">
                  <NbaTeamLogo abbr={matchup.home} size={16} />
                  <TeamTraceButton abbreviation={matchup.home} traced={matchup.home === tracedTeam} onToggle={toggleTeam} />
                </span>
              </span>
            ))}
          </div>
        </div>
      </Card>

      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Heading size="card" className="sm:text-xl">Who plays when</Heading>
          <span className="text-xs text-muted">
            tap a team to trace it · tap a column header to sort
            {days.length > 21 && ' · scroll sideways for the rest of the window'}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted">
          Teams play {window.minGames}–{window.maxGames} games in this window · {window.ordinaryTeams} of {rows.length} at{' '}
          {window.modalGames}
        </p>
        <div className="mt-3">
          <TeamNightGrid
            days={days}
            rows={rows}
            selectedDayIndex={dayIndex}
            tracedTeam={tracedTeam}
            onSelectDay={setSelectedDayIndex}
            onToggleTeam={toggleTeam}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
          <span><span className="mr-1 inline-block h-3 w-3 rounded-sm bg-accent align-[-2px]" />plays</span>
          <span><span className="mr-1 inline-block h-3 w-3 rounded-sm bg-warning-solid align-[-2px]" />second night of a back-to-back</span>
          <span><span className="mr-1 inline-block h-3 w-3 rounded-sm bg-track-2 align-[-2px]" />off</span>
          <span><span className="mr-1 inline-block h-3 w-3 rounded-sm border border-line-strong align-[-2px]" />league-wide dark night</span>
        </div>
        <p className="mt-3 text-xs text-muted">
          <b className="text-ink-4">G</b> = games in the window. <b className="text-ink-4">Δ</b> = whole games above or
          below the count most teams have; <b className="text-ink-4">—</b> means ordinary.{' '}
          <b className="text-ink-4">B2B</b> = back-to-backs inside the window.{' '}
          <b className="text-ink-4">Next</b> = first game from today.
        </p>
        <p className="mt-2 text-xs text-muted">
          Nights are <b className="text-ink-4">US Eastern game dates</b>, the same dates ESPN scores against.
        </p>
      </Card>
    </div>
  )
}
