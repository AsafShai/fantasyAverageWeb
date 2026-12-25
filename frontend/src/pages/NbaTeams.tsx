import { useEffect, useRef } from 'react';
import NbaTeamSelect from '../components/NbaTeamSelect';
import { useSearchParams } from 'react-router';
import { useGetNbaTeamsListQuery } from '../store/api/fantasyApi';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import { getErrorMessage } from '../utils/errorMessage';
import PlayerNameLink from '../components/PlayerNameLink';
import type { DepthChartPosition } from '../types/api';
import TeamB2bRestSection from '../components/TeamB2bRestSection';
import TeamScheduleView from '../components/TeamScheduleView';
import { DEPTH_LABELS, DEPTH_MAX as MAX_DEPTH, useNbaDepthChart } from '../hooks/useNbaDepthChart';
import DepthChartExcludeFilters from '../components/nba/DepthChartExcludeFilters';
import { DEPTH_CHART_INJURY_BADGE, depthChartInjuryClass } from '../components/nba/depthChartInjuryStyle';
import InjuryBadge from '../components/InjuryBadge';
import { badgeFromStatus } from '../utils/injuryBadges';
import { useMobileRedesign } from '../mobile/flag';
import MobileNbaTeams from '../mobile/nba/MobileNbaTeams';
import { Heading, Table } from '../ui'

function FaMark() {
  return (
    <span
      title="Free agent"
      className="inline-flex rounded-full bg-sunken-2 px-1.5 py-0.5 text-3xs font-semibold uppercase tracking-wide text-muted"
    >
      FA
    </span>
  );
}

function DepthChartTable({ positions, freeAgentIds }: { positions: DepthChartPosition[]; freeAgentIds: ReadonlySet<string> }) {
  return (
    <Table aria-label="Depth chart" size="lg" lines boxClassName="rounded-lg border border-line">
      <thead className="border-b border-line">
        <tr>
          <th scope="col" className="font-semibold whitespace-nowrap w-36">Position</th>
          {DEPTH_LABELS.map((label) => (
            <th scope="col" key={label} className="font-semibold whitespace-nowrap">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="bg-surface">
        {positions.map((pos) => (
          <tr
            key={pos.abbreviation}
            className="border-b border-line-soft hover:bg-sunken transition-colors"
          >
            <th scope="row" className="ui-row-name py-2.5 text-xs font-semibold text-muted uppercase tracking-wider whitespace-nowrap w-36">
              {pos.display_name}
            </th>
            {Array.from({ length: MAX_DEPTH }, (_, i) => {
              const player = pos.players[i];
              return (
                <td key={i} className="py-2.5 whitespace-nowrap">
                  {player ? (
                    <div className="flex items-center gap-2">
                      <PlayerNameLink name={player.display_name} playerId={player.id} />
                      {freeAgentIds.has(player.id) && <FaMark />}
                      {player.injury && (player.injury.source === 'espn' ? (
                        <InjuryBadge info={badgeFromStatus(player.display_name, player.injury.status, 'espn')} />
                      ) : (
                        <span className={`${DEPTH_CHART_INJURY_BADGE} ${depthChartInjuryClass(player.injury.status)}`}>
                          {player.injury.status}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-ghost">—</span>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function DepthChartView({ teamId }: { teamId: string }) {
  const {
    data,
    isLoading,
    error,
    freeAgentIds,
    excludedStatuses,
    toggleStatus,
    removeDuplicates,
    setRemoveDuplicates,
    clearFilters,
    positions: filteredPositions,
  } = useNbaDepthChart(teamId);

  if (isLoading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={getErrorMessage(error, 'Failed to load depth chart')} />;
  if (!data) return null;

  return (
    <div>
      <div className="flex items-center gap-3 mb-4">
        {data.team_logo && (
          <img src={data.team_logo} alt={data.team_name} className="w-10 h-10 object-contain" />
        )}
        <div>
          <Heading>{data.team_name}</Heading>
          <p className="text-sm text-muted">{data.record}</p>
        </div>
      </div>

      <DepthChartExcludeFilters
        variant="desktop"
        positions={data.positions}
        excludedStatuses={excludedStatuses}
        toggleStatus={toggleStatus}
        removeDuplicates={removeDuplicates}
        setRemoveDuplicates={setRemoveDuplicates}
        onClear={clearFilters}
      />

      <DepthChartTable positions={filteredPositions} freeAgentIds={freeAgentIds} />
    </div>
  );
}

export default function NbaTeams() {
  const { data: teams, isLoading, error } = useGetNbaTeamsListQuery();
  const [searchParams, setSearchParams] = useSearchParams();
  // URL is the source of truth so in-page navigation (e.g. global search) switches teams.
  const selectedTeamId = searchParams.get('team') ?? '';
  const openedFromLink = useRef(Boolean(searchParams.get('team')));
  const mobileRedesign = useMobileRedesign();

  useEffect(() => {
    if (!openedFromLink.current || isLoading || !selectedTeamId) return;
    document.getElementById('nba-depth-chart-heading')?.scrollIntoView({ block: 'start' });
    openedFromLink.current = false;
  }, [isLoading, selectedTeamId]);

  const handleSelectTeam = (teamId: string) => {
    setSearchParams(teamId ? { team: teamId } : {}, { replace: true });
  };

  if (mobileRedesign) {
    return (
      <MobileNbaTeams
        teams={teams}
        isLoading={isLoading}
        error={error}
        selectedTeamId={selectedTeamId}
        onSelectTeam={handleSelectTeam}
      />
    );
  }

  return (
    <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="mb-6">
        <Heading as="h1" size="hero" brand className="mb-2">
          NBA Teams
        </Heading>
        <p className="text-ink-4">Select a team to explore its depth chart and schedule</p>
      </div>

      {isLoading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={getErrorMessage(error, 'Failed to load teams')} />
      ) : (
        <>
          <div className="mb-6">
            <NbaTeamSelect teams={teams ?? []} value={selectedTeamId} onChange={handleSelectTeam} />
          </div>

          {selectedTeamId && (
            <div className="space-y-10">
              <section aria-labelledby="nba-depth-chart-heading" className="scroll-mt-20">
                <Heading id="nba-depth-chart-heading" className="font-semibold mb-4">Depth chart</Heading>
                <DepthChartView key={`depth-${selectedTeamId}`} teamId={selectedTeamId} />
              </section>
              <section aria-labelledby="nba-b2b-rest-heading" className="scroll-mt-20 w-full">
                <Heading id="nba-b2b-rest-heading" className="font-semibold mb-4">
                  B2B rest
                </Heading>
                <TeamB2bRestSection key={`b2b-${selectedTeamId}`} teamId={selectedTeamId} />
              </section>
              <section aria-labelledby="nba-team-schedule-heading">
                <TeamScheduleView key={`schedule-${selectedTeamId}`} teamId={selectedTeamId} />
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
