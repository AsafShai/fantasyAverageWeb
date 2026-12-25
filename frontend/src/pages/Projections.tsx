import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { SlateCalendarPicker } from '../components/projections/SlateCalendarPicker';
import { usePersistedState } from '../hooks/usePersistedState';
import { useFollowedWeights } from '../hooks/useCategoryWeights';
import type { CategoryWeights } from '../utils/categoryWeights';
import { YourWeightsTag } from '../components/playerRankings/YourWeightsTag';
import { useGetMatchupsTodayQuery, useGetMatchupDatesQuery, useGetUpcomingDatesQuery, useGetCurrentSlateDateQuery, useGetAllPlayersQuery, useGetTeamsListQuery } from '../store/api/fantasyApi';
import { FF_PAST_SLATES } from '../config/featureFlags';
import type { Player, PlayerMatchup } from '../types/api';
import { useAdjustableProjection, fmtProjStat, projPctParts } from '../hooks/useAdjustableProjection';
import { useLineups, outTeammates, type TeamLineup } from '../hooks/useLineups';
import { LineupButton, LineupChanges, LineupDialog } from '../components/projections/Lineup';
import { DesktopMinutes, FantasyTeamsMenu, IntegerSwitch, MatchupMark, NbaTeamMenu, ProjectionHeat, ProjectionHeatKey, ProjectionStatusDot, ProjectionZ } from '../components/projections/ProjectionBits';
import { useMobileRedesign } from '../mobile/flag';
import MobileProjections from '../mobile/projections/MobileProjections';
import { coherentInts } from '../utils/coherentRound';
import {
  PROJECTION_STAT_COLS, PROJECTION_STATUS, PROJECTION_Z_CATEGORIES, PROJECTION_Z_TITLE, displayedProjectionStats, projectionCategoryZ, projectionLineZ, projectionScoreExplanation, projectionZPool, sortProjectionRows,
  type ProjectionSortDir, type ProjectionSortKey,
} from '../utils/projectionDisplay';
import type { RankingCategory } from '../utils/playerRankings';
import { matchesNbaTeam } from '../components/playerRankings/nbaTeams';
import ErrorMessage from '../components/ErrorMessage';
import InjuryBadge from '../components/InjuryBadge';
import PlayerNameLink from '../components/PlayerNameLink';
import { badgeFromStatus, slateStatus } from '../utils/injuryBadges';
import { leadWithMyTeam } from '../myTeam/display';
import { useMyTeam } from '../context/MyTeamContext';
import { useFollowMyTeamValue } from '../hooks/useFollowMyTeam';
import { Button, Card, Heading, Loading, SearchInput, SkeletonRows, SortHeader, Table, useAnnounce } from '../ui'
import { PlayerHeadshot } from '../components/PlayerHeadshot'
import { NbaTeamLogo } from '../components/NbaTeamSelect'

const CELL = 'px-3 py-2'
const HEAD = 'px-3 py-2.5'

function PctCell({ pct, made, attempts, ok }: { pct: string; made: string; attempts: string; ok: boolean }) {
  return (
    <span className="inline-flex flex-col items-center leading-none">
      <span className="text-sm font-semibold tabular-nums text-ink">{pct}</span>
      {ok && <span className="mt-1 text-2xs tabular-nums text-muted">{made}/{attempts}</span>}
    </span>
  )
}

function HeatCell({ z, label, children, strong = false }: {
  z?: number
  label: string
  children: ReactNode
  strong?: boolean
}) {
  return (
    <td className={`h-px border-l border-line p-0 text-center tabular-nums ${strong ? 'border-r' : ''}`}>
      <ProjectionHeat z={z} label={label} className={`flex h-full min-h-12 items-center justify-center px-2.5 py-2 ${strong ? 'text-sm font-semibold text-ink' : 'text-compact font-medium text-ink-2'}`}>
        {children}
      </ProjectionHeat>
    </td>
  )
}

function ProjectionRow({ matchup, integerMode, playerId, lineup, edited, onOpenLineup, zPool, weights, resetKey, onAdjusted }: {
  matchup: PlayerMatchup; integerMode: boolean
  playerId: number | undefined
  lineup: TeamLineup | undefined
  edited: boolean
  onOpenLineup: (team: string, player: string) => void
  zPool: Player[]
  weights?: CategoryWeights
  resetKey: number
  onAdjusted: (name: string, on: boolean) => void
}) {
  const { proj, minutes, stats, setMinutes: onSlider, resetToDefault, isAdjusted } = useAdjustableProjection(matchup, resetKey);
  useEffect(() => {
    onAdjusted(matchup.player_name, isAdjusted)
    return () => onAdjusted(matchup.player_name, false)
  }, [isAdjusted, matchup.player_name, onAdjusted])
  const shown = stats ? displayedProjectionStats(stats, integerMode) : null
  const z = shown ? projectionCategoryZ(matchup, shown, zPool) : {}
  const zOf = (key: string) => z[PROJECTION_Z_CATEGORIES[key] as RankingCategory]
  const lineZ = shown ? projectionLineZ(matchup, shown, zPool, weights) : undefined
  const lineExplanation = shown ? projectionScoreExplanation(matchup, shown, zPool) : null
  const injury = badgeFromStatus(matchup.player_name, slateStatus(matchup), matchup.injury_source, matchup)
  const initials = matchup.player_name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')

  const status = !proj || proj.status === 'red' || !stats ? 'red' : proj.status
  const identity = (
    <th scope="row" className={`ui-row-name ${CELL} max-w-60 font-medium text-ink`}>
      <span className="inline-flex min-w-0 items-center gap-2.5">
        <span className="relative inline-flex">
          <PlayerHeadshot playerId={playerId} size={36} fallback={initials} />
          <ProjectionStatusDot status={status} reason={proj?.reason} />
        </span>
        <span className="min-w-0">
          <PlayerNameLink name={matchup.player_name} playerId={playerId} className="block truncate text-sm font-semibold text-ink hover:text-link hover:underline" />
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-2xs text-muted">
            <NbaTeamLogo abbr={matchup.pro_team} size={14} />
            <span className="font-medium text-ink-4">{matchup.pro_team}</span>
            {matchup.positions?.length ? <span>{matchup.positions.join('/')}</span> : null}
            <InjuryBadge info={injury} />
          </span>
        </span>
      </span>
    </th>
  )

  if (!proj || proj.status === 'red' || !stats) {
    return (
      <tr className="border-t border-line bg-well/40">
        {identity}
        <td className={`${CELL} text-muted`}>
          <MatchupMark team={matchup.pro_team} opponent={matchup.opponent} home={matchup.is_home} />
        </td>
        <td colSpan={10} className={`${CELL} text-sm text-faint`} title={proj?.reason}>Not enough history to project</td>
      </tr>
    );
  }

  const coherent = integerMode ? coherentInts(stats) : null;
  const fg = projPctParts(stats.fg_pct, coherent ? coherent.fgm : stats.fgm, coherent ? coherent.fga : stats.fga, integerMode);
  const ft = projPctParts(stats.ft_pct, coherent ? coherent.ftm : stats.ftm, coherent ? coherent.fta : stats.fta, integerMode);
  const shownMinutes = Math.round(minutes)
  const defaultMinutes = Math.round(proj.default_minutes)

  return (
    <tr className="border-t border-line hover:bg-selected">
      {identity}
      <td className={`${CELL} text-muted`}>
        <MatchupMark team={matchup.pro_team} opponent={matchup.opponent} home={matchup.is_home} />
      </td>
      <td className={`${CELL} whitespace-nowrap`}>
        <div className="flex items-center gap-2">
          <DesktopMinutes
            value={shownMinutes}
            playerName={matchup.player_name}
            adjusted={isAdjusted}
            defaultMinutes={defaultMinutes}
            onChange={onSlider}
            onReset={resetToDefault}
          />
          {lineup && (
            <LineupButton team={matchup.pro_team} out={outTeammates(matchup)} edited={edited} onOpen={() => onOpenLineup(matchup.pro_team, matchup.player_name)} />
          )}
        </div>
        {isAdjusted && <p className="mt-1 text-2xs font-semibold text-warning-strong">Edited · default {defaultMinutes}</p>}
      </td>
      <td className={`${CELL} text-center`} title={PROJECTION_Z_TITLE}>
        <ProjectionZ z={lineZ} name={matchup.player_name} playerId={playerId} explanation={lineExplanation} weights={weights} />
      </td>
      <HeatCell z={zOf('fg_pct')} label="FG%"><PctCell pct={fg.pct} made={fg.m} attempts={fg.a} ok={fg.ok} /></HeatCell>
      <HeatCell z={zOf('ft_pct')} label="FT%"><PctCell pct={ft.pct} made={ft.m} attempts={ft.a} ok={ft.ok} /></HeatCell>
      {PROJECTION_STAT_COLS.map(([key, label]) => (
        <HeatCell key={key} z={zOf(key)} label={label} strong={key === 'pts'}>
          {coherent && (key === 'pts' || key === 'three_pm')
            ? coherent[key]
            : fmtProjStat(stats[key] as number, integerMode)}
        </HeatCell>
      ))}
    </tr>
  );
}

export default function Projections() {
  const mobile = useMobileRedesign();
  const [slateDate, setSlateDate] = useState('');
  const { data: upcomingDates = [] } = useGetUpcomingDatesQuery();
  const { data: pastDates = [] } = useGetMatchupDatesQuery(undefined, { skip: !FF_PAST_SLATES });
  const { data: currentSlateDate } = useGetCurrentSlateDateQuery();
  const { data: matchups = [], isLoading: matchupsLoading, error, refetch } = useGetMatchupsTodayQuery(
    slateDate ? slateDate.replaceAll('-', '') : undefined
  );
  const isLiveSlate = slateDate === '' && !!currentSlateDate;
  const canEdit = isLiveSlate || upcomingDates.includes(slateDate);
  const lineups = useLineups(matchups, canEdit, refetch);
  const hasMinutesModel = useMemo(() => matchups.some((m) => m.projection?.significant), [matchups]);
  const [lineupFor, setLineupFor] = useState<{ team: string; player: string } | null>(null);
  const openLineup = lineupFor ? lineups.dialog(lineupFor.team, lineupFor.player) : undefined;
  const openedFrom = lineupFor && lineups.rows.find((m) => m.player_name === lineupFor.player)?.projection;
  const [integerMode, setIntegerMode] = usePersistedState('projections.integerMode', true);
  const [search, setSearch] = useState('');
  // Teams picked in each filter; none = all. Fantasy team '0' is free agents and waivers.
  const [nbaTeams, setNbaTeams] = useState<string[]>([]);
  const [fantasyTeamIds, setFantasyTeamIds] = useState<string[]>([]);
  const [resetKey, setResetKey] = useState(0)
  const [adjusted, setAdjusted] = useState<Set<string>>(() => new Set())
  const markAdjusted = useCallback((name: string, on: boolean) => {
    setAdjusted(current => {
      if (current.has(name) === on) return current
      const next = new Set(current)
      if (on) next.add(name)
      else next.delete(name)
      return next
    })
  }, [])
  const [sort, setSort] = useState<{ key: ProjectionSortKey; dir: ProjectionSortDir }>({ key: 'z', dir: 'desc' });
  const { myTeamId, isMyTeam } = useMyTeam();
  useFollowMyTeamValue(
    fantasyTeamIds.length === 0 ? null : fantasyTeamIds.join(),
    myTeamId == null ? null : String(myTeamId),
    (id) => setFantasyTeamIds([id]),
  );

  const { data: allPlayers, isLoading: playersLoading } = useGetAllPlayersQuery({ page: 1, limit: 1200 });
  // The order is by Z against these players: without them the list would open in one order and jump to another.
  const isLoading = matchupsLoading || playersLoading;
  const { data: teamsList } = useGetTeamsListQuery();
  const fantasyTeams = leadWithMyTeam(teamsList ?? [], myTeamId).map((t) => ({ id: String(t.team_id), name: t.team_name, mine: isMyTeam(t.team_id) }));

  const playerTeamMap = useMemo(() => {
    const m = new Map<string, number>();
    allPlayers?.players.forEach((p) => m.set(p.player_name, p.status === 'ONTEAM' ? p.team_id : 0));
    return m;
  }, [allPlayers]);

  const withGames = useMemo(() => lineups.rows.filter((m) => {
    if (!m.on_depth_chart) return false;
    if (canEdit && (m.injury_status === 'Out' || m.injury_status === 'Suspended')
      && (!hasMinutesModel || m.projection?.counted_out !== false) && !lineups.switchedOn.has(m.player_name)) return false;
    return true;
  }), [lineups.rows, lineups.switchedOn, canEdit, hasMinutesModel]);

  const nbaTeamOptions = useMemo(
    // A picked team stays listed on a slate it does not play, so it can be unpicked.
    () => Array.from(new Set([...withGames.map((m) => m.pro_team), ...nbaTeams])).sort(),
    [withGames, nbaTeams]
  );

  const filtered = useMemo(() => {
    return withGames.filter((m) => {
      if (search && !m.player_name.toLowerCase().includes(search.toLowerCase())) return false;
      if (!matchesNbaTeam(m.pro_team, nbaTeams)) return false;
      if (fantasyTeamIds.length > 0 && !fantasyTeamIds.includes(String(playerTeamMap.get(m.player_name)))) return false;
      return true;
    });
  }, [withGames, search, nbaTeams, fantasyTeamIds, playerTeamMap]);

  const weights = useFollowedWeights()
  const zPool = useMemo(
    () => projectionZPool(allPlayers?.players, withGames, integerMode),
    [allPlayers?.players, withGames, integerMode],
  )

  const rows = useMemo(
    () => sortProjectionRows(filtered, sort.key, sort.dir, zPool, integerMode, weights),
    [filtered, sort, zPool, integerMode, weights],
  )
  const filtersOn = search !== '' || nbaTeams.length > 0 || fantasyTeamIds.length > 0
  useAnnounce(isLoading || mobile ? null : `${rows.length} players`, 900);

  const playerIdMap = useMemo(() => {
    const m = new Map<string, number>();
    allPlayers?.players.forEach((p) => { if (p.player_id != null) m.set(p.player_name, p.player_id); });
    return m;
  }, [allPlayers]);

  const toggleSort = (key: ProjectionSortKey) => {
    setSort(current => current?.key === key
      ? { key, dir: current.dir === 'desc' ? 'asc' : 'desc' }
      : { key, dir: 'desc' })
  }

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
        nbaTeams={nbaTeams}
        setNbaTeams={setNbaTeams}
        nbaTeamOptions={nbaTeamOptions}
        fantasyTeamIds={fantasyTeamIds}
        setFantasyTeamIds={setFantasyTeamIds}
        fantasyTeams={fantasyTeams}
        matchups={filtered}
        lineups={lineups}
        totalWithGames={withGames.length}
        playerIdMap={playerIdMap}
        zPool={zPool}
        weights={weights}
      />
    );
  }

  if (error) return <ErrorMessage message="Failed to load projections." />;

  const slateLabel = slateDate || currentSlateDate
  const whatIf = !!slateDate

  return (
    <div className="mx-auto max-w-screen-2xl space-y-3 overflow-x-clip p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <Heading as="h1" size="page" brand>Projections</Heading>
            <span className={`rounded-full px-2 py-0.5 text-2xs font-semibold ${whatIf ? 'bg-chip-amber text-on-chip-amber' : 'bg-chip-green text-on-chip-green'}`}>
              {whatIf ? 'What-if' : 'Live'}
            </span>
          </div>
          <p className="mt-1 max-w-prose text-sm text-muted">
            {whatIf
              ? `Slate of ${slateDate}. Predictions use current player state.`
              : slateLabel
                ? `Tonight's games · ${slateLabel}`
                : "Live model projections for tonight's games."}
          </p>
          <YourWeightsTag className="mt-1" />
        </div>
        <div className="flex items-center gap-2" title="Pick a game day. Only dates with games are available.">
          <span className="text-2xs font-semibold uppercase tracking-wide text-muted">Slate</span>
          <SlateCalendarPicker
            slateDate={slateDate}
            currentSlateDate={currentSlateDate}
            upcomingDates={upcomingDates}
            pastDates={FF_PAST_SLATES ? pastDates : []}
            onChange={setSlateDate}
          />
        </div>
      </header>

      <Card className="space-y-2.5 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={search}
            onChange={setSearch}
            label="Search player"
            placeholder="Search player..."
            className="w-full sm:w-56"
          />
          <NbaTeamMenu value={nbaTeams} options={nbaTeamOptions} onChange={setNbaTeams} />
          <FantasyTeamsMenu value={fantasyTeamIds} teams={fantasyTeams} onChange={setFantasyTeamIds} />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <IntegerSwitch on={integerMode} onChange={setIntegerMode} />
            <span className="rounded-full bg-sunken px-2.5 py-1 text-xs font-semibold tabular-nums text-ink-3">{isLoading ? 'Loading…' : `${rows.length} players`}</span>
          </div>
          {filtersOn && (
            <Button variant="ghost" size="sm" onClick={() => { setSearch(''); setNbaTeams([]); setFantasyTeamIds([]) }}>
              Clear filters
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-2">
          <ul className="flex flex-wrap gap-3 text-2xs text-muted" aria-label="Projection confidence">
            {(Object.keys(PROJECTION_STATUS) as (keyof typeof PROJECTION_STATUS)[]).map(status => (
              <li key={status} className="inline-flex items-center gap-1.5" title={PROJECTION_STATUS[status].hint}>
                <span className={`size-2 rounded-full ${status === 'green' ? 'bg-good-solid' : status === 'amber' ? 'bg-warning-solid' : 'bg-bad-solid'}`} aria-hidden="true" />
                <span className="font-medium text-ink-3">{PROJECTION_STATUS[status].label}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            {adjusted.size > 0 && (
              <Button variant="outline" size="sm" onClick={() => setResetKey(key => key + 1)}>
                Reset to default minutes
              </Button>
            )}
            <ProjectionHeatKey />
          </div>
        </div>
      </Card>

      <LineupChanges playerIds={playerIdMap} changes={lineups.changes} onDrop={lineups.drop} onResetAll={lineups.resetAll}
        stalled={lineups.stalled.length} onRetry={lineups.retry} />
      {isLoading ? (
        <Loading className="rounded-xl border border-line bg-surface p-4">
          <SkeletonRows count={8} row="h-14 border-b border-line-soft" />
        </Loading>
      ) : (
      <Table aria-label="Projections" size="own" head="caps" pinned tall className="text-sm" boxClassName="rounded-xl border border-line bg-surface shadow-sm">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={`${HEAD} w-52`}>Player</th>
            <th scope="col" className={`${HEAD} w-28`}>Matchup</th>
            <SortHeader active={sort.key === 'min'} dir={sort.dir} onSort={() => toggleSort('min')} className={`${HEAD} w-48`}>Minutes</SortHeader>
            <SortHeader active={sort.key === 'z'} dir={sort.dir} onSort={() => toggleSort('z')} align="center" className={`${HEAD} border-l border-line`} title={PROJECTION_Z_TITLE} label="Z-score">Z</SortHeader>
            <SortHeader active={sort.key === 'fg_pct'} dir={sort.dir} onSort={() => toggleSort('fg_pct')} align="center" className={`${HEAD} border-l border-line`}>FG%</SortHeader>
            <SortHeader active={sort.key === 'ft_pct'} dir={sort.dir} onSort={() => toggleSort('ft_pct')} align="center" className={`${HEAD} border-l border-line`}>FT%</SortHeader>
            {PROJECTION_STAT_COLS.map(([key, label]) => (
              <SortHeader key={key} active={sort.key === key} dir={sort.dir} onSort={() => toggleSort(key)} align="center" className={`${HEAD} border-l border-line ${key === 'pts' ? 'border-r' : ''}`}>{label}</SortHeader>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((matchup) => (
            <ProjectionRow key={matchup.player_name} matchup={matchup} integerMode={integerMode} playerId={playerIdMap.get(matchup.player_name)}
              lineup={lineups.lineups.get(matchup.pro_team)} edited={lineups.edited(matchup.pro_team, matchup.player_name)} onOpenLineup={(team, player) => setLineupFor({ team, player })}
              zPool={zPool} weights={weights} resetKey={resetKey} onAdjusted={markAdjusted} />
          ))}
          {rows.length === 0 && (
            <tr><td colSpan={12} className="px-4 py-12 text-center text-sm text-muted">
              {withGames.length === 0
                ? (slateDate ? `No games on ${slateDate}.` : 'No games today.')
                : 'No players match the filters.'}
            </td></tr>
          )}
        </tbody>
      </Table>
      )}
      {openLineup && (
        <LineupDialog
          lineup={openLineup}
          playerIds={playerIdMap}
          player={lineupFor && openedFrom ? { name: lineupFor.player, minutes: openedFrom.default_minutes } : undefined}
          scope={lineups.scope}
          onScope={lineups.setScope}
          sort={lineups.sort}
          onSort={lineups.setSort}
          onSetPlays={(name, plays) => lineupFor && lineups.setPlays(openLineup.team, lineupFor.player, name, plays)}
          onReset={() => lineupFor && lineups.reset(openLineup.team, lineupFor.player)}
          onClose={() => setLineupFor(null)}
        />
      )}
    </div>
  );
}
