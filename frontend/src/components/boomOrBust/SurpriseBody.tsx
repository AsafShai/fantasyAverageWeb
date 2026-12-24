import { useMemo } from 'react';
import { SCORE_LABEL, SLIDER_MIN, type Threshold } from './useThreshold';
import { applyFilters, type SurpriseFilters } from './filters';
import type { NightSurprises, PeriodSurprises } from '../../types/api';
import { useMobileRedesign } from '../../mobile/flag';
import { useGetTeamsListQuery, useGetSurprisesForPeriodQuery } from '../../store/api/fantasyApi';
import { SurpriseCard, ScoreSlider } from './SurpriseCard';
import { fmtDay, fmtRange } from './nights';
import { buildShareMessage } from '../share/boomOrBustMessage';
import { SHARE_ROWS, BoomOrBustShareCard } from '../share/BoomOrBustShareCard';
import { ShareCardButton } from '../share/ShareCardButton';
import LoadingSpinner from '../LoadingSpinner';
import { isNotFound, shownRows } from './surpriseRows';
import ErrorMessage from '../ErrorMessage';

interface FilterProps {
  /** The score bars, held by the page: the NBA team list follows them too. */
  good: Threshold;
  bad: Threshold;
  filters: SurpriseFilters;
  /** What is filtered, for the share card; null with no filter on. */
  filtered: string | null;
}

const filterKey = (filters: SurpriseFilters) => `${filters.fantasyTeam}|${filters.nbaTeam}|${filters.lineup}`;
const shareUrl = () => `${window.location.origin}/boom-or-bust`;

export function NightBody({ night, isLatest, good, bad, filters, filtered }: { night: NightSurprises; isLatest: boolean } & FilterProps) {
  const mobile = useMobileRedesign();
  const { data: leagueTeams } = useGetTeamsListQuery();
  const booms = useMemo(() => shownRows(applyFilters(night.good, filters, leagueTeams), 'good', good.value), [night, filters, leagueTeams, good.value]);
  const busts = useMemo(() => shownRows(applyFilters(night.bad, filters, leagueTeams), 'bad', bad.value), [night, filters, leagueTeams, bad.value]);
  const dateLabel = fmtDay(night.game_date, false);
  const shareText = useMemo(
    () => buildShareMessage(dateLabel, booms.slice(0, SHARE_ROWS), busts.slice(0, SHARE_ROWS), shareUrl()),
    [dateLabel, booms, busts],
  );
  return (
    <>
      <div className="flex justify-end">
        <ShareCardButton
          title="Boom or Bust"
          shareText={shareText}
          renderCard={({ dark }) => (
            <BoomOrBustShareCard
              dark={dark}
              kicker={isLatest ? 'last night' : dateLabel}
              subtitle={`${fmtDay(night.game_date, true)} · ${night.games} game${night.games === 1 ? '' : 's'}${filtered ? ` · ${filtered}` : ''}`}
              booms={booms}
              busts={busts}
              rules={{ good: `${SCORE_LABEL.good} ${good.value.toFixed(1)}`, bad: `${SCORE_LABEL.bad}${bad.value.toFixed(1)}` }}
            />
          )}
        />
      </div>
      <div className={mobile ? 'space-y-3' : 'space-y-6'}>
        <SurpriseCard title="💥 Booms" kind="good" slider={<ScoreSlider kind="good" threshold={good} />} resetKey={`${good.value}|${filterKey(filters)}`} shown={booms} />
        <SurpriseCard title="💩 Busts" kind="bad" slider={<ScoreSlider kind="bad" threshold={bad} />} resetKey={`${bad.value}|${filterKey(filters)}`} shown={busts} />
      </div>
      <p className={mobile ? 'text-xs text-mr-muted' : 'text-xs text-muted'}>
        Scores compare each player with his own history and with what the model expected for his minutes.
        Players the model can't estimate yet (fewer than 10 career games, or new to its data) are scored on their own history only.
        {' '}Computed {new Date(night.computed_at).toLocaleString('en-US')}.
      </p>
    </>
  );
}

/** Several nights at once: each boom or bust night is its own row, on the
 * same score bar as a single night, with the same sliders (and the same
 * remembered values). The server sends every player-night past the sliders'
 * lowest point, so moving a slider filters in place, like a night. */
export function PeriodBody({ start, end, kicker, good, bad, filters, filtered }: { start: string; end: string; kicker: string } & FilterProps) {
  const mobile = useMobileRedesign();
  const { data, isFetching, error } = useGetSurprisesForPeriodQuery({ start, end, minScore: SLIDER_MIN });
  const period: PeriodSurprises | undefined = data && data.start === start && data.end === end ? data : undefined;
  const { data: leagueTeams } = useGetTeamsListQuery();
  const booms = useMemo(() => (period ? shownRows(applyFilters(period.good, filters, leagueTeams), 'good', good.value) : []), [period, filters, leagueTeams, good.value]);
  const busts = useMemo(() => (period ? shownRows(applyFilters(period.bad, filters, leagueTeams), 'bad', bad.value) : []), [period, filters, leagueTeams, bad.value]);
  const label = fmtRange(start, end);
  const shareText = useMemo(
    () => buildShareMessage(label, booms.slice(0, SHARE_ROWS), busts.slice(0, SHARE_ROWS), shareUrl()),
    [label, booms, busts],
  );

  if (!period && isFetching) return <LoadingSpinner />;
  if (!period && error && isNotFound(error)) {
    return (
      <div className="bg-surface shadow-lg rounded-lg border border-line p-8 text-center text-muted">
        No nights scored between {label}.
      </div>
    );
  }
  if (!period) return <ErrorMessage message="Failed to load this period's surprises." />;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {`${period.nights} night${period.nights === 1 ? '' : 's'} · ${period.games} games · ${period.players_scored.toLocaleString('en-US')} performances scored`}
        </p>
        <ShareCardButton
          title="Boom or Bust"
          shareText={shareText}
          renderCard={({ dark }) => (
            <BoomOrBustShareCard
              dark={dark}
              kicker={kicker}
              subtitle={`${label} · ${period.nights} nights · ${period.games} games${filtered ? ` · ${filtered}` : ''}`}
              booms={booms}
              busts={busts}
              rules={{ good: `${SCORE_LABEL.good} ${good.value.toFixed(1)}`, bad: `${SCORE_LABEL.bad}${bad.value.toFixed(1)}` }}
              showDate
            />
          )}
        />
      </div>
      <div className={mobile ? 'space-y-3' : 'space-y-6'}>
        <SurpriseCard title="💥 Booms" kind="good" slider={<ScoreSlider kind="good" threshold={good} />} resetKey={`${good.value}|${filterKey(filters)}`} shown={booms} showDate />
        <SurpriseCard title="💩 Busts" kind="bad" slider={<ScoreSlider kind="bad" threshold={bad} />} resetKey={`${bad.value}|${filterKey(filters)}`} shown={busts} showDate />
      </div>
      <p className={mobile ? 'text-xs text-mr-muted' : 'text-xs text-muted'}>
        Every performance between {label} with a score past the bar, the same bar as a single night. A player with
        more than one such game appears once per game.
        {' '}Computed {new Date(period.computed_at).toLocaleString('en-US')}.
      </p>
    </>
  );
}
