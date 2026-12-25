import { useEffect, useMemo, useState } from 'react';
import { useInjuryData } from '../hooks/useInjuryData';
import { useDebounce } from '../hooks/useDebounce';
import { useKeptState } from '../hooks/useKeptState';
import InjuryFilters from '../components/injuries/InjuryFilters';
import InjuryTable from '../components/injuries/InjuryTable';
import NotificationsPanel from '../components/injuries/NotificationsPanel';
import EspnStatusSection from '../components/injuries/EspnStatusSection';
import { isNbaFreeAgent } from '../utils/injuryBadges';
import { useGetInjuryBadgesQuery } from '../store/api/fantasyApi';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import { useMyTeam } from '../context/MyTeamContext';
import { useGetNbaTeamsListQuery, useGetTeamDetailQuery } from '../store/api/fantasyApi';
import { normalizePlayerName } from '../utils/playerName';
import { useMobileRedesign } from '../mobile/flag';
import MobileInjuries from '../mobile/nba/MobileInjuries';
import { useInjuryPlayerId } from '../components/injuries/injuryVisualHooks';

interface Filters {
  search: string;
  teams: string[];
  statuses: string[];
}

import { injuryTeamKey } from '../components/injuries/injuryFormat';
import { Heading, Button, useAnnounce } from '../ui'

/** Widest first. The two narrower choices nest, so only one can be on. */
type InjuryScope = 'all' | 'teams' | 'players'

const INJURY_SCOPES: { id: InjuryScope; label: string; hint: string }[] = [
  { id: 'all', label: 'All', hint: '' },
  { id: 'teams', label: "My players' teams", hint: 'Every injury on an NBA team where one of your players plays.' },
  { id: 'players', label: 'My players', hint: 'Only players on your roster.' },
]

function InjuryScopeControl({
  scope,
  onChange,
  rosterError,
  teamsError,
}: {
  scope: InjuryScope
  onChange: (scope: InjuryScope) => void
  rosterError: boolean
  teamsError: boolean
}) {
  const hint = INJURY_SCOPES.find(option => option.id === scope)?.hint
  return (
    <div>
      <div
        role="radiogroup"
        aria-label="Whose injuries to show"
        className="flex w-full max-w-full flex-col overflow-hidden rounded-lg border border-line-strong lg:inline-flex lg:w-auto lg:flex-row"
      >
        {INJURY_SCOPES.map(option => {
          const selected = scope === option.id
          return (
            <label
              key={option.id}
              className={`flex min-h-[2.75rem] cursor-pointer items-center justify-center border-b border-line px-4 py-2.5 text-center text-sm font-medium leading-snug last:border-b-0 has-[:focus-visible]:relative has-[:focus-visible]:z-10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset lg:min-h-0 lg:min-w-0 lg:whitespace-nowrap lg:border-b-0 lg:border-r lg:px-4 lg:py-2 lg:last:border-r-0 ${
                option.id === 'teams' ? 'lg:flex-[1.35]' : 'lg:shrink-0'
              } ${
                selected
                  ? 'bg-accent text-white has-[:focus-visible]:ring-white'
                  : 'bg-surface text-ink-3 hover:bg-sunken has-[:focus-visible]:ring-focus'
              }`}
            >
              <input
                type="radio"
                name="injury-scope"
                value={option.id}
                checked={selected}
                onChange={() => onChange(option.id)}
                className="sr-only"
              />
              {option.label}
            </label>
          )
        })}
      </div>
      {hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}
      {rosterError && <p className="mt-1.5 text-xs text-muted">Could not load your roster, showing every injury.</p>}
      {teamsError && <p className="mt-1.5 text-xs text-muted">Could not load NBA teams, showing every injury.</p>}
    </div>
  )
}

export default function Injuries() {
  const { records, recentlyUpdated, loading, error, notifications, lastReportTime } = useInjuryData();
  const [filters, setFilters] = useKeptState<Filters>('injuries.filters', { search: '', teams: [], statuses: [] });
  const [notifOpen, setNotifOpen] = useState(false);
  const { myTeam, myTeamId } = useMyTeam();
  // One choice: everyone, the NBA teams your players are on, or only your players.
  const [scope, setScope] = useKeptState<InjuryScope>('injuries.scope', 'all');
  const rosterNeeded = scope !== 'all';
  const rosterQuery = useGetTeamDetailQuery(
    { teamId: myTeamId ?? 0 },
    { skip: myTeamId == null || !rosterNeeded },
  );
  const nbaTeamsQuery = useGetNbaTeamsListQuery(undefined, { skip: myTeamId == null || scope !== 'teams' });
  const debouncedSearch = useDebounce(filters.search, 300);
  const mobileRedesign = useMobileRedesign();

  const rosterNames = useMemo(() => {
    const names = new Set<string>();
    for (const player of rosterQuery.data?.players ?? []) {
      names.add(normalizePlayerName(player.player_name));
    }
    return names;
  }, [rosterQuery.data]);

  const rosterFilterOn = myTeamId != null && scope === 'players' && rosterQuery.isSuccess;
  const myNbaTeamKeys = useMemo(() => {
    const keys = new Set<string>();
    const nameByAbbr = new Map((nbaTeamsQuery.data ?? []).map(team => [team.abbreviation, team.team_name]));
    for (const player of rosterQuery.data?.players ?? []) {
      const abbr = player.pro_team?.trim();
      if (!abbr || abbr === 'FA') continue;
      keys.add(injuryTeamKey(abbr));
      const name = nameByAbbr.get(abbr);
      if (name) keys.add(injuryTeamKey(name));
    }
    return keys;
  }, [rosterQuery.data, nbaTeamsQuery.data]);
  const nbaTeamsFilterOn = myTeamId != null && scope === 'teams' && rosterQuery.isSuccess && nbaTeamsQuery.isSuccess;

  const scopeDataLoading =
    myTeamId != null &&
    scope !== 'all' &&
    (rosterQuery.isLoading || (scope === 'teams' && nbaTeamsQuery.isLoading));

  /** Rows visible for the current scope, before search / team / status filters. */
  const recordsInScope = useMemo(() => {
    if (scope === 'all' || myTeamId == null) return records;
    if (scope === 'players') {
      if (!rosterFilterOn) return records;
      return records.filter(r => rosterNames.has(normalizePlayerName(r.player)));
    }
    if (scope === 'teams') {
      if (!nbaTeamsFilterOn) return records;
      return records.filter(r => myNbaTeamKeys.has(injuryTeamKey(r.team)));
    }
    return records;
  }, [records, scope, myTeamId, rosterFilterOn, rosterNames, nbaTeamsFilterOn, myNbaTeamKeys]);


  // Today's players the NBA report does not cover, with ESPN's status. The same
  // scope, search, team and status filters apply to them as to the table.
  const { data: badgeData } = useGetInjuryBadgesQuery(undefined, { pollingInterval: 5 * 60 * 1000 });
  const espnInScope = useMemo(() => (badgeData?.badges ?? []).filter(b => {
    if (b.source !== 'espn') return false;
    // Not on any NBA team: not an injury-report concern (other pages still show his ESPN status).
    if (isNbaFreeAgent(b)) return false;
    if (rosterFilterOn && !rosterNames.has(normalizePlayerName(b.player))) return false;
    if (nbaTeamsFilterOn && !myNbaTeamKeys.has(injuryTeamKey(b.team))) return false;
    return true;
  }), [badgeData, rosterFilterOn, rosterNames, nbaTeamsFilterOn, myNbaTeamKeys]);

  const teamOptions = useMemo(
    () => Array.from(new Set([
      ...recordsInScope.map(r => r.team),
      ...espnInScope.flatMap(b => (b.team_name ? [b.team_name] : [])),
    ])).sort(),
    [recordsInScope, espnInScope],
  );

  const espnBadges = useMemo(() => espnInScope.filter(b => {
    if (debouncedSearch && !b.player.toLowerCase().includes(debouncedSearch.toLowerCase())) return false;
    if (filters.teams.length > 0 && !(b.team_name && filters.teams.includes(b.team_name))) return false;
    if (filters.statuses.length > 0 && !filters.statuses.includes(b.status)) return false;
    return true;
  }), [espnInScope, debouncedSearch, filters.teams, filters.statuses]);
  const playerIdFor = useInjuryPlayerId(records.length === 0 && espnInScope.length === 0);

  useEffect(() => {
    if (loading) return; // no teams to compare with yet
    const allowed = new Set(teamOptions);
    setFilters(prev => {
      const teams = prev.teams.filter(t => allowed.has(t));
      if (teams.length === prev.teams.length) return prev;
      return { ...prev, teams };
    });
  }, [teamOptions, loading, setFilters]);

  const filteredRecords = useMemo(() => {
    return records
      .filter(r => {
        const matchesSearch =
          !debouncedSearch ||
          r.player.toLowerCase().includes(debouncedSearch.toLowerCase());
        const matchesTeam = filters.teams.length === 0 || filters.teams.includes(r.team);
        const matchesStatus = filters.statuses.length === 0 || filters.statuses.includes(r.status);
        const matchesRoster = !rosterFilterOn || rosterNames.has(normalizePlayerName(r.player));
        const matchesNbaTeam = !nbaTeamsFilterOn || myNbaTeamKeys.has(injuryTeamKey(r.team));
        return matchesSearch && matchesTeam && matchesStatus && matchesRoster && matchesNbaTeam;
      })
  }, [records, debouncedSearch, filters.teams, filters.statuses, rosterFilterOn, rosterNames, nbaTeamsFilterOn, myNbaTeamKeys]);
  useAnnounce(loading ? null : `${filteredRecords.length} players`, 900)


  if (mobileRedesign) {
    return (
      <MobileInjuries
        espnBadges={espnBadges}
        playerIdFor={playerIdFor}
        loading={loading}
        error={error}
        records={records}
        filteredRecords={filteredRecords}
        recentlyUpdated={recentlyUpdated}
        notifications={notifications}
        lastReportTime={lastReportTime}
        filters={filters}
        onFilters={setFilters}
        teamOptions={teamOptions}
        teamsDisabled={scopeDataLoading}
        teamsPlaceholder={myTeam && scope !== 'all' ? 'All teams in view' : 'All Teams'}
        scopes={myTeam ? INJURY_SCOPES : null}
        scope={scope}
        onScope={setScope}
        rosterError={rosterNeeded && rosterQuery.isError}
        teamsError={scope === 'teams' && nbaTeamsQuery.isError}
        rosterLoading={Boolean(myTeam && rosterNeeded && (rosterQuery.isLoading || (scope === 'teams' && nbaTeamsQuery.isLoading)))}
      />
    );
  }

  return (
    <>
      {/* Scoped styles for responsive height constraints */}
      <style>{`
        .injury-table-scroll { overflow-y: auto; }
        .injury-sidebar { min-height: 12rem; }
        @media (min-width: 1024px) {
          .injury-table-scroll { max-height: calc(100vh - 22rem); }
          .injury-sidebar { height: calc(100vh - 16rem); }
        }
      `}</style>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 overflow-x-hidden lg:overflow-x-visible">
        <div className="mb-4">
          <Heading as="h1" size="page" className="text-ink-2">Injury Report</Heading>
          <p className="text-sm text-muted mt-1">
            Live NBA injury statuses - updates streamed in real-time. Times shown in your local timezone.
          </p>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : error ? (
          <ErrorMessage message={error} />
        ) : (
          <div className="flex flex-col lg:flex-row gap-4">
            {/* Mobile-only collapsible notifications strip */}
            <div className="lg:hidden">
              <Button
                variant="raised"
                size="md"
                onClick={() => setNotifOpen(o => !o)}
                aria-expanded={notifOpen}
                className="rounded-lg py-2.5 w-full flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <span>Notifications</span>
                  {notifications.length > 0 && (
                    <span className="bg-accent-bright text-white text-xs font-bold px-2 py-0.5 rounded-full">
                      {notifications.length}
                    </span>
                  )}
                </span>
                <svg aria-hidden="true" className={`w-4 h-4 text-faint transition-transform ${notifOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </Button>
              {notifOpen && (
                <div className="mt-1 border border-line rounded-lg overflow-y-auto" style={{ maxHeight: '16rem' }}>
                  <NotificationsPanel notifications={notifications} />
                </div>
              )}
            </div>

            {/* Left panel — filters + table */}
            <div className="flex-1 min-w-0">
              <div className="mb-4 space-y-3">
                {myTeam && (
                  <InjuryScopeControl
                    scope={scope}
                    onChange={setScope}
                    rosterError={rosterNeeded && rosterQuery.isError}
                    teamsError={scope === 'teams' && nbaTeamsQuery.isError}
                  />
                )}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {myTeam && scope !== 'all' && (
                      <p className="text-xs text-muted">
                        Search and filters below apply within your selection above.
                      </p>
                    )}
                    <InjuryFilters
                      filters={filters}
                      onChange={setFilters}
                      teams={teamOptions}
                      teamsDisabled={scopeDataLoading}
                      teamsPlaceholder={myTeam && scope !== 'all' ? 'All teams in view' : 'All Teams'}
                    />
                  </div>
                  {lastReportTime && (
                    <span className="text-xs text-faint shrink-0 pt-2">
                      Last report: {new Date(lastReportTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                </div>
              </div>
              <div className="injury-table-scroll">
                {myTeam && rosterNeeded && (rosterQuery.isLoading || (scope === 'teams' && nbaTeamsQuery.isLoading)) ? (
                  <p className="py-6 text-sm text-muted">Loading your roster…</p>
                ) : (
                  <InjuryTable
                    records={filteredRecords}
                    totalCount={records.length}
                    playerIdFor={playerIdFor}
                    recentlyUpdated={recentlyUpdated}
                  />
                )}
              </div>
              {records.length > 0 && (
                <p className="text-xs text-faint mt-2">
                  Showing {filteredRecords.length} of {records.length} player(s)
                </p>
              )}
              <EspnStatusSection badges={espnBadges} playerIdFor={playerIdFor} />
            </div>

            {/* Desktop sidebar — notifications */}
            <div className="injury-sidebar hidden lg:block lg:w-72 lg:shrink-0">
              <NotificationsPanel notifications={notifications} />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
