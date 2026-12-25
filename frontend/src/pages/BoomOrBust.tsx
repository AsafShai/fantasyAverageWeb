import { useState, useMemo } from 'react';
import { useMobileRedesign } from '../mobile/flag';
import { NO_FILTERS, filterOptions, filtersLabel, type SurpriseFilters } from '../components/boomOrBust/filters';
import {
  useGetSurpriseDatesQuery,
  useGetLatestSurprisesQuery,
  useGetSurprisesForDateQuery,
  useGetSurprisesForPeriodQuery,
  useGetTeamsListQuery,
} from '../store/api/fantasyApi';
import { addDays, seasonStart, fmtDay, fmtRange } from '../components/boomOrBust/nights';
import { SLIDER_MIN, useThreshold } from '../components/boomOrBust/useThreshold';
import { useMyTeam } from '../context/MyTeamContext';
import { TeamFilters } from '../components/boomOrBust/TeamFilters';
import { PeriodBody, NightBody } from '../components/boomOrBust/SurpriseBody';
import { isNotFound, shownRows } from '../components/boomOrBust/surpriseRows';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import { PhoneButton, ChipRow, Chip, PhoneNotice, Heading, Button, Notice } from '../ui';
import '../mobile/pages/playerRankings/playerRankings.css';

type Preset = 'night' | '7d' | '30d' | 'season' | 'custom';

// Named, marked and ordered like the Player Rankings period chips; this page
// opens on Last night.
const PRESETS: { id: Preset; label: string; emoji: string; kicker: string }[] = [
  { id: 'season', label: 'Full Season', emoji: '📅', kicker: 'season so far' },
  { id: 'night', label: 'Last night', emoji: '🌙', kicker: 'last night' },
  { id: '7d', label: 'Last 7 Days', emoji: '🔥', kicker: 'last 7 days' },
  { id: '30d', label: 'Last 30 Days', emoji: '📈', kicker: 'last 30 days' },
  { id: 'custom', label: 'Custom', emoji: '📆', kicker: 'custom period' },
];

export default function BoomOrBust() {
  const mobile = useMobileRedesign();
  const [preset, setPreset] = useState<Preset>('night');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [custom, setCustom] = useState<{ start: string; end: string } | null>(null);
  // Kept here so a team stays picked while the period changes.
  const [filters, setFilters] = useState<SurpriseFilters>(NO_FILTERS);
  const { data: dates = [] } = useGetSurpriseDatesQuery();
  const latestDate = dates[0] ?? null;

  // The period on screen: one night (the newest, or one picked with ‹ › or a
  // one-day custom range) or a range of nights.
  const range = useMemo((): { start: string; end: string } | null => {
    if (!latestDate || preset === 'night') return null;
    if (preset === '7d') return { start: addDays(latestDate, -6), end: latestDate };
    if (preset === '30d') return { start: addDays(latestDate, -29), end: latestDate };
    if (preset === 'season') return { start: seasonStart(dates), end: latestDate };
    return custom;
  }, [preset, latestDate, dates, custom]);
  const singleNight = range !== null && range.start === range.end ? range.start : null;
  const isPeriod = range !== null && singleNight === null;
  const nightDate = preset === 'night' ? selectedDate : singleNight;

  const latest = useGetLatestSurprisesQuery(undefined, { skip: isPeriod || nightDate !== null });
  const forDate = useGetSurprisesForDateQuery(nightDate ?? '', { skip: isPeriod || nightDate === null });
  // currentData, not data: data keeps the previous night while the next one
  // loads, and a second ‹ click during that window would pick the same date again.
  const { currentData: night, isLoading, isFetching, error } = nightDate === null ? latest : forDate;

  // The period's rows are the ones PeriodBody asks for: one request, shared.
  const periodRows = useGetSurprisesForPeriodQuery(
    { start: range?.start ?? '', end: range?.end ?? '', minScore: SLIDER_MIN },
    { skip: !isPeriod || !range },
  ).currentData;
  const { data: leagueTeams } = useGetTeamsListQuery();
  const { myTeamId } = useMyTeam();
  const good = useThreshold('good');
  const bad = useThreshold('bad');
  const options = useMemo(() => {
    const source = isPeriod ? periodRows : night;
    if (!source) return filterOptions([], filters, { leagueTeams, myTeamId });
    const pastBars = [...shownRows(source.good, 'good', good.value), ...shownRows(source.bad, 'bad', bad.value)];
    return filterOptions([...source.good, ...source.bad], filters, { leagueTeams, myTeamId, pastBars });
  }, [isPeriod, periodRows, night, filters, leagueTeams, myTeamId, good.value, bad.value]);
  const filtered = filtersLabel(filters, options.fantasyTeams);
  const teamFilters = (
    <TeamFilters filters={filters} onChange={setFilters} fantasyTeams={options.fantasyTeams} nbaTeams={options.nbaTeams} />
  );

  const shownDate = nightDate ?? night?.game_date ?? null;
  const idx = shownDate ? dates.indexOf(shownDate) : -1;
  const prevDate = idx >= 0 && idx + 1 < dates.length ? dates[idx + 1] : null;
  const nextDate = idx > 0 ? dates[idx - 1] : null;
  const onLatest = nightDate === null || (dates.length > 0 && shownDate === dates[0]);
  // "No games last night" comes from the nightly's own ledger, not the viewer's
  // clock: the newest run handled a later night than the one shown and found no
  // games. Before the nightly has run for a night, nothing is claimed.
  const noGamesRun = useMemo(() => {
    const run = night?.latest_run;
    return run && run.status === 'no_games' && run.game_date > night.game_date ? run : null;
  }, [night]);

  const pick = (p: Preset) => {
    setPreset(p);
    if (p === 'night') setSelectedDate(null);
    if (p === 'custom' && !custom && latestDate) setCustom({ start: addDays(latestDate, -6), end: latestDate });
  };
  // Typing a start after the end (or the reverse) swaps them rather than refusing.
  const setCustomEnd = (which: 'start' | 'end', value: string) => {
    if (!custom || !value) return;
    const next = { ...custom, [which]: value };
    setCustom(next.start <= next.end ? next : { start: next.end, end: next.start });
  };


  let body;
  if (isPeriod && range) {
    const kicker = PRESETS.find((p) => p.id === preset)?.kicker ?? 'period';
    body = <PeriodBody key={`${range.start}_${range.end}`} start={range.start} end={range.end} kicker={kicker} good={good} bad={bad} filters={filters} filtered={filtered} />;
  } else if (isLoading || (isFetching && !night)) {
    body = <LoadingSpinner />;
  } else if (error && isNotFound(error)) {
    body = (
      <div className="bg-surface shadow-lg rounded-lg border border-line p-8 text-center text-muted">
        {nightDate ? `No results for ${fmtDay(nightDate, false)}.` : 'No nights scored yet. The nightly job fills this page every morning.'}
      </div>
    );
  } else if (error || !night) {
    body = <ErrorMessage message="Failed to load last night's surprises." />;
  } else {
    body = <NightBody key={night.game_date} night={night} isLatest={night.game_date === latestDate} good={good} bad={bad} filters={filters} filtered={filtered} />;
  }

  let subtitle = 'Surprises and disappointments of the last NBA night.';
  if (isPeriod && range) subtitle = fmtRange(range.start, range.end);
  else if (night) subtitle = `${fmtDay(night.game_date, true)} · ${night.games} games · ${night.players_scored} of ${night.players_played} players scored · ${night.players_with_estimate} with a model estimate`;

  const customDate = (end: 'start' | 'end', className: string) => (
    <input type="date" aria-label={end === 'start' ? 'From' : 'To'} className={className} value={custom?.[end]}
      min={dates[dates.length - 1]} max={latestDate ?? undefined}
      onChange={(e) => setCustomEnd(end, e.target.value)} />
  )

  if (mobile) {
    return (
      <div className="mr-root mr-page">
        <div>
          <h1 className="mr-h1">Boom or Bust</h1>
          <p className="mr-meta">{subtitle}</p>
        </div>
        {preset === 'night' && (
          <div className="mr-frow">
            <PhoneButton size="sm" disabled={!prevDate} onClick={() => prevDate && setSelectedDate(prevDate)} aria-label="Previous night">‹</PhoneButton>
            <PhoneButton size="sm" disabled={!nextDate} onClick={() => nextDate && setSelectedDate(nextDate)} aria-label="Next night">›</PhoneButton>
            {!onLatest && <PhoneButton size="sm" onClick={() => setSelectedDate(null)}>Latest</PhoneButton>}
          </div>
        )}
        {dates.length > 0 && (
          <>
            <ChipRow label="Period">
              {PRESETS.map((p) => (
                <Chip key={p.id} selected={preset === p.id} onClick={() => pick(p.id)}>{p.emoji} {p.label}</Chip>
              ))}
            </ChipRow>
            {preset === 'custom' && custom && (
              <div className="mr-frow">
                {customDate('start', 'mr-field')}
                <span>–</span>
                {customDate('end', 'mr-field')}
              </div>
            )}
            {teamFilters}
          </>
        )}
        {night && noGamesRun && preset === 'night' && selectedDate === null && (
          <PhoneNotice className="py-2.5 text-compact">
            No games on {fmtDay(noGamesRun.game_date, false)} — showing the latest night with results ({fmtDay(night.game_date, false)}).
          </PhoneNotice>
        )}
        {body}
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Heading as="h1" size="page">Boom or Bust</Heading>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
        {preset === 'night' && (
          <div className="flex items-center gap-2">
            <Button size="xs" className="text-sm font-normal bg-surface" disabled={!prevDate} onClick={() => prevDate && setSelectedDate(prevDate)} aria-label="Previous night">‹</Button>
            <Button size="xs" className="text-sm font-normal bg-surface" disabled={!nextDate} onClick={() => nextDate && setSelectedDate(nextDate)} aria-label="Next night">›</Button>
            {!onLatest && (
              <Button size="xs" className="text-sm font-normal bg-surface" onClick={() => setSelectedDate(null)}>Latest</Button>
            )}
          </div>
        )}
      </div>

      {dates.length > 0 && (
        <section className="pr-filters mr-root" aria-label="Boom or Bust filters">
          <div className="pr-block">
            <span className="pr-label">Period</span>
            <div className="pr-period-line">
              <div className="pr-period" role="group" aria-label="Period">
                {PRESETS.map((p) => (
                  <button key={p.id} type="button" className={`pr-period-btn${preset === p.id ? ' pr-period-on' : ''}`} aria-pressed={preset === p.id} onClick={() => pick(p.id)}>
                    <span aria-hidden="true">{p.emoji}</span>
                    {p.label}
                  </button>
                ))}
              </div>
              {preset === 'custom' && custom && (
                <span className="flex items-center gap-2 text-sm text-muted">
                  {customDate('start', 'pr-select min-h-8 px-2.5')}
                  –
                  {customDate('end', 'pr-select min-h-8 px-2.5')}
                </span>
              )}
            </div>
          </div>
          {teamFilters}
        </section>
      )}

      {night && noGamesRun && preset === 'night' && selectedDate === null && (
        <Notice className="rounded-lg py-3 text-on-chip-amber">
          No games on {fmtDay(noGamesRun.game_date, false)} — showing the latest night with results ({fmtDay(night.game_date, false)}).
        </Notice>
      )}

      {body}
    </div>
  );
}
