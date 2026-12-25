import { useMemo, useState } from 'react';
import { SlateOptions } from '../components/SlateOptions';
import { usePersistedState } from '../hooks/usePersistedState';
import { useGetMatchupsTodayQuery, useGetMatchupDatesQuery, useGetUpcomingDatesQuery, useGetCurrentSlateDateQuery, useGetAllPlayersQuery, useGetTeamsListQuery } from '../store/api/fantasyApi';
import { FF_PAST_SLATES } from '../config/featureFlags';
import type { PlayerMatchup, ProjectionStats } from '../types/api';
import { useAdjustableProjection, fmtProjStat, projPctParts } from '../hooks/useAdjustableProjection';
import { useLineups, outTeammates, type TeamLineup } from '../hooks/useLineups';
import { LineupButton, LineupChanges, LineupDialog } from '../components/projections/Lineup';
import { useMobileRedesign } from '../mobile/flag';
import MobileProjections from '../mobile/projections/MobileProjections';
import { coherentInts } from '../utils/coherentRound';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import InjuryBadge from '../components/InjuryBadge';
import { badgeFromStatus, slateStatus } from '../utils/injuryBadges';
import { fantasyTeamOptionLabel, leadWithMyTeam } from '../myTeam/display';
import { useMyTeam } from '../context/MyTeamContext';
import { useFollowMyTeamValue } from '../hooks/useFollowMyTeam';
import { Heading, Select, TextInput, Button, Table, Checkbox, useAnnounce } from '../ui'
import { StatusDot } from '../components/StatusDot'
import { PlayerHeadshot } from '../components/PlayerHeadshot'

const STAT_COLS: [keyof ProjectionStats, string][] = [
  ['three_pm', '3PM'], ['reb', 'REB'], ['ast', 'AST'], ['stl', 'STL'], ['blk', 'BLK'], ['pts', 'PTS'],
];

function VFrac({ m, a }: { m: string; a: string }) {
  return (
    <span className="inline-flex flex-col items-center leading-[0.9] text-xs align-middle ml-1 text-muted">
      <span className="border-b border-current px-0.5">{m}</span>
      <span>{a}</span>
    </span>
  );
}

function ProjectionRow({ matchup, integerMode, playerId, lineup, edited, onOpenLineup }: {
  matchup: PlayerMatchup; integerMode: boolean
  playerId: number | undefined
  /** His team's significant players, when who plays can be changed (the live slate). */
  lineup: TeamLineup | undefined
  /** His numbers follow the visitor's what-if, not the injury report. */
  edited: boolean
  onOpenLineup: (team: string, player: string) => void
}) {
  const { proj, minutes, stats, setMinutes: onSlider, resetToDefault, isAdjusted } = useAdjustableProjection(matchup);

  // No projection at all (e.g. a rookie with no feature-store history yet) is
  // the same "not enough data" case as a red-status/no-stats projection —
  // still show the player and their game, just without projected numbers.
  if (!proj || proj.status === 'red' || !stats) {
    return (
      <tr className="border-t border-line-soft">
        <th scope="row" className="ui-row-name whitespace-nowrap font-medium text-ink">
          <span className="inline-flex items-center gap-2">
            <StatusDot status="red" reason={proj?.reason} />
            <PlayerHeadshot playerId={playerId} />
            <span>{matchup.player_name}</span>
            <InjuryBadge info={badgeFromStatus(matchup.player_name, slateStatus(matchup), matchup.injury_source, matchup)} />
          </span>
        </th>
        <td className="whitespace-nowrap text-muted">
          {matchup.pro_team} {matchup.is_home ? 'vs' : '@'} {matchup.opponent}
        </td>
        <td colSpan={9} className="italic text-faint" title={proj?.reason}>not enough data</td>
      </tr>
    );
  }

  // Coherent integer rounding: PTS reads like a plain round while the
  // displayed identity PTS = 2·FGM + 3PM + FTM stays exact.
  const coherent = integerMode ? coherentInts(stats) : null;
  const fg = projPctParts(stats.fg_pct, coherent ? coherent.fgm : stats.fgm, coherent ? coherent.fga : stats.fga, integerMode);
  const ft = projPctParts(stats.ft_pct, coherent ? coherent.ftm : stats.ftm, coherent ? coherent.fta : stats.fta, integerMode);

  return (
    <tr className="border-t border-line-soft hover:bg-selected">
      <td className="whitespace-nowrap font-medium text-ink">
        <span className="inline-flex items-center gap-2">
            <StatusDot status={proj.status} reason={proj.reason} />
            <PlayerHeadshot playerId={playerId} />
            <span>{matchup.player_name}</span>
            <InjuryBadge info={badgeFromStatus(matchup.player_name, slateStatus(matchup), matchup.injury_source, matchup)} />
          </span>
      </td>
      <td className="whitespace-nowrap text-muted">
        {matchup.pro_team} {matchup.is_home ? 'vs' : '@'} {matchup.opponent}
      </td>
      <td>
        <div className="flex items-center gap-2 min-w-[120px]">
          <input
            aria-label={`Minutes for ${matchup.player_name}`}
            type="range" min={0} max={48} step={1} value={Math.round(minutes)}
            onChange={(e) => onSlider(Number(e.target.value))}
            className="w-24 accent-accent"
          />
          <span className="tabular-nums w-6 text-right text-sm">{Math.round(minutes)}</span>
          <Button size="bare"
            onClick={resetToDefault}
            aria-label={`Reset ${matchup.player_name} to default minutes`}
            title={`Reset to default (${Math.round(proj.default_minutes)} min)`}
            className={`rounded text-xs leading-none px-1 py-0.5 text-muted ${isAdjusted ? '' : 'invisible'}`}
          >
            ↺
          </Button>
          {lineup && (
            <LineupButton team={matchup.pro_team} out={outTeammates(matchup)} edited={edited} onOpen={() => onOpenLineup(matchup.pro_team, matchup.player_name)} />
          )}
        </div>
      </td>
      <td className="px-2 text-right tabular-nums whitespace-nowrap">{fg.pct}{fg.ok && <VFrac m={fg.m} a={fg.a} />}</td>
      <td className="px-2 text-right tabular-nums whitespace-nowrap">{ft.pct}{ft.ok && <VFrac m={ft.m} a={ft.a} />}</td>
      {STAT_COLS.map(([key]) => (
        <td key={key} className="px-2 text-right tabular-nums whitespace-nowrap">
          {coherent && (key === 'pts' || key === 'three_pm')
            ? coherent[key]
            : fmtProjStat(stats[key] as number, integerMode)}
        </td>
      ))}
    </tr>
  );
}

export default function Projections() {
  const mobile = useMobileRedesign();
  // Slate picker: everyone sees the next game days; past dates (what-if/debug
  // view — that day's games with CURRENT player state) are flag-gated.
  const [slateDate, setSlateDate] = useState('');
  const { data: upcomingDates = [] } = useGetUpcomingDatesQuery();
  const { data: pastDates = [] } = useGetMatchupDatesQuery(undefined, { skip: !FF_PAST_SLATES });
  const { data: currentSlateDate } = useGetCurrentSlateDateQuery();
  const { data: matchups = [], isLoading, error, refetch } = useGetMatchupsTodayQuery(
    slateDate ? slateDate.replaceAll('-', '') : undefined
  );
  // Live slate = the "Upcoming (live)" view resolving to today's real slate date.
  // Only there do we hide Out players outright; an explicit picked date is a
  // what-if/debug view where Out is tag-only (InjuryBadge), never filtered.
  const isLiveSlate = slateDate === '' && !!currentSlateDate;
  // Who plays tonight, per team: the injury report unless the visitor says otherwise.
  // Who plays can be changed on the live slate and on any coming game day, not on a past one.
  const canEdit = isLiveSlate || upcomingDates.includes(slateDate);
  const lineups = useLineups(matchups, canEdit, refetch);
  // Only the minutes model marks significant players: without it every default is the plain one.
  const hasMinutesModel = useMemo(() => matchups.some((m) => m.projection?.significant), [matchups]);
  const [lineupFor, setLineupFor] = useState<{ team: string; player: string } | null>(null);
  const openLineup = lineupFor ? lineups.dialog(lineupFor.team, lineupFor.player) : undefined;
  const openedFrom = lineupFor && lineups.rows.find((m) => m.player_name === lineupFor.player)?.projection;
  const [integerMode, setIntegerMode] = usePersistedState('projections.integerMode', true);
  const [search, setSearch] = useState('');
  const [nbaTeam, setNbaTeam] = useState('');
  const [fantasyTeamId, setFantasyTeamId] = useState('');
  const { myTeamId, isMyTeam } = useMyTeam();
  useFollowMyTeamValue(
    fantasyTeamId === '' ? null : fantasyTeamId,
    myTeamId == null ? null : String(myTeamId),
    setFantasyTeamId,
  );

  const { data: allPlayers } = useGetAllPlayersQuery({ page: 1, limit: 1200 });
  const { data: fantasyTeams } = useGetTeamsListQuery();

  const playerTeamMap = useMemo(() => {
    const m = new Map<string, number>();
    allPlayers?.players.forEach((p) => m.set(p.player_name, p.status === 'ONTEAM' ? p.team_id : 0));
    return m;
  }, [allPlayers]);

  const withGames = useMemo(() => lineups.rows.filter((m) => {
    if (!m.on_depth_chart) return false;
    // An Out player is hidden only while the minutes count him out: not one
    // the visitor switched to playing, nor one ESPN expects back by a later game.
    // With the minutes model a player the minutes take as playing stays (ESPN's
    // Out for a later day he is expected back by); without it, hide by status.
    if (canEdit && (m.injury_status === 'Out' || m.injury_status === 'Suspended')
      && (!hasMinutesModel || m.projection?.counted_out !== false) && !lineups.switchedOn.has(m.player_name)) return false;
    return true;
  }), [lineups.rows, lineups.switchedOn, canEdit, hasMinutesModel]);

  const nbaTeamOptions = useMemo(
    () => Array.from(new Set(withGames.map((m) => m.pro_team))).sort(),
    [withGames]
  );

  const filtered = useMemo(() => {
    return withGames.filter((m) => {
      if (search && !m.player_name.toLowerCase().includes(search.toLowerCase())) return false;
      if (nbaTeam && m.pro_team !== nbaTeam) return false;
      if (fantasyTeamId !== '') {
        const teamId = playerTeamMap.get(m.player_name);
        if (String(teamId ?? '') !== fantasyTeamId) return false;
      }
      return true;
    });
  }, [withGames, search, nbaTeam, fantasyTeamId, playerTeamMap]);
  // The phone page says its count itself.
  useAnnounce(isLoading || mobile ? null : `${filtered.length} players`, 900);

  // Phone cards link the name to the player sheet, which needs the ESPN id.
  const playerIdMap = useMemo(() => {
    const m = new Map<string, number>();
    allPlayers?.players.forEach((p) => { if (p.player_id != null) m.set(p.player_name, p.player_id); });
    return m;
  }, [allPlayers]);

  if (mobile) {
    return (
      <MobileProjections
        isLoading={isLoading}
        error={!!error}
        slateDate={slateDate}
        setSlateDate={setSlateDate}
        upcomingDates={upcomingDates}
        pastDates={FF_PAST_SLATES ? pastDates : []}
        currentSlateDate={currentSlateDate}
        integerMode={integerMode}
        setIntegerMode={setIntegerMode}
        search={search}
        setSearch={setSearch}
        nbaTeam={nbaTeam}
        setNbaTeam={setNbaTeam}
        nbaTeamOptions={nbaTeamOptions}
        fantasyTeamId={fantasyTeamId}
        setFantasyTeamId={setFantasyTeamId}
        fantasyTeams={leadWithMyTeam(fantasyTeams ?? [], myTeamId).map((t) => ({ id: String(t.team_id), name: t.team_name, mine: isMyTeam(t.team_id) }))}
        matchups={filtered}
        lineups={lineups}
        totalWithGames={withGames.length}
        playerIdMap={playerIdMap}
      />
    );
  }

  if (isLoading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message="Failed to load projections." />;

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6 overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Heading as="h1" size="page">Projections</Heading>
          <p className="text-sm text-muted">
            {slateDate
              ? `Slate of ${slateDate} — predictions use current player state (what-if view).`
              : "Live model projections for tonight's games."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-ink-4 cursor-pointer select-none" title="Pick a game day. Past dates (debug) show that slate with current player state.">
            <span>Slate</span>
            <Select
              value={slateDate}
              onChange={(e) => setSlateDate(e.target.value)}
              className="rounded py-1 max-w-[60vw] sm:max-w-none"
            >
              <SlateOptions value={slateDate} current={currentSlateDate} upcoming={upcomingDates} past={pastDates} />
            </Select>
          </label>
          <label className="flex items-center gap-2 text-sm text-ink-4 cursor-pointer select-none">
            <Checkbox checked={integerMode} onChange={(e) => setIntegerMode(e.target.checked)} className="accent-accent" />
            Integer projections
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <TextInput
          aria-label="Search player"
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search player..."
          className="rounded px-3 w-48"
        />
        <Select aria-label="NBA team" value={nbaTeam} onChange={(e) => setNbaTeam(e.target.value)} className="rounded px-3">
          <option value="">All NBA Teams</option>
          {nbaTeamOptions.map((t) => <option key={t} value={t}>{t}</option>)}
        </Select>
        <Select
          aria-label="Fantasy team"
          value={fantasyTeamId}
          onChange={(e) => setFantasyTeamId(e.target.value)}
          className="rounded px-3"
        >
          <option value="">All Fantasy Teams</option>
          <option value="0">Free Agents / Waivers</option>
          {leadWithMyTeam(fantasyTeams ?? [], myTeamId).map((t) => (
            <option key={t.team_id} value={t.team_id}>{fantasyTeamOptionLabel(t.team_name, isMyTeam(t.team_id))}</option>
          ))}
        </Select>
        <span className="text-sm text-muted">{filtered.length} players</span>
      </div>

      <LineupChanges playerIds={playerIdMap} changes={lineups.changes} onDrop={lineups.drop} onResetAll={lineups.resetAll}
        stalled={lineups.stalled.length} onRetry={lineups.retry} />
      <Table aria-label="Projections" head="plain" pinned tall boxClassName="bg-surface shadow-lg rounded-lg border border-line">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">Matchup</th>
            <th scope="col" className="w-40">Minutes</th>
            <th scope="col" className="px-2 text-right">FG%</th>
            <th scope="col" className="px-2 text-right">FT%</th>
            {STAT_COLS.map(([, label]) => <th scope="col" key={label} className="px-2 text-right">{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {filtered.map((matchup) => (
            <ProjectionRow key={matchup.player_name} matchup={matchup} integerMode={integerMode} playerId={playerIdMap.get(matchup.player_name)}
              lineup={lineups.lineups.get(matchup.pro_team)} edited={lineups.edited(matchup.pro_team, matchup.player_name)} onOpenLineup={(team, player) => setLineupFor({ team, player })} />
          ))}
          {filtered.length === 0 && (
            <tr><td colSpan={9} className="py-8 text-center text-faint">
              {withGames.length === 0
                ? (slateDate ? `No games on ${slateDate}.` : 'No games today.')
                : 'No players match the filters.'}
            </td></tr>
          )}
        </tbody>
      </Table>
      {openLineup && (
        <LineupDialog
          lineup={openLineup}
          playerIds={playerIdMap}
          player={lineupFor && openedFrom ? { name: lineupFor.player, minutes: openedFrom.default_minutes } : undefined}
          scope={lineups.scope}
          onScope={lineups.setScope}
          onSetPlays={(name, plays) => lineupFor && lineups.setPlays(openLineup.team, lineupFor.player, name, plays)}
          onReset={() => lineupFor && lineups.reset(openLineup.team, lineupFor.player)}
          onClose={() => setLineupFor(null)}
        />
      )}
    </div>
  );
}
