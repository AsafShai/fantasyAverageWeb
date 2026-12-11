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

function FaMark() {
  return (
    <span
      title="Free agent"
      className="inline-flex rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:bg-gray-800 dark:text-gray-400"
    >
      FA
    </span>
  );
}

function DepthChartTable({ positions, freeAgentIds }: { positions: DepthChartPosition[]; freeAgentIds: ReadonlySet<string> }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 text-sm">
        <thead className="bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
          <tr>
            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap w-36">Position</th>
            {DEPTH_LABELS.map((label) => (
              <th key={label} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="bg-white dark:bg-gray-900">
          {positions.map((pos) => (
            <tr
              key={pos.abbreviation}
              className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            >
              <td className="px-4 py-2.5 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap w-36">
                {pos.display_name}
              </td>
              {Array.from({ length: MAX_DEPTH }, (_, i) => {
                const player = pos.players[i];
                return (
                  <td key={i} className="px-4 py-2.5 whitespace-nowrap">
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
                      <span className="text-gray-300">—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
          <h2 className="text-xl font-bold text-gray-900">{data.team_name}</h2>
          <p className="text-sm text-gray-500">{data.record}</p>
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
        <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent mb-2">
          NBA Teams
        </h1>
        <p className="text-gray-600">Select a team to explore its depth chart and schedule</p>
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
                <h2 id="nba-depth-chart-heading" className="mb-4 text-xl font-semibold text-gray-900">Depth chart</h2>
                <DepthChartView key={`depth-${selectedTeamId}`} teamId={selectedTeamId} />
              </section>
              <section aria-labelledby="nba-b2b-rest-heading" className="scroll-mt-20 w-full">
                <h2 id="nba-b2b-rest-heading" className="mb-4 text-xl font-semibold text-gray-900 dark:text-gray-100">
                  B2B rest
                </h2>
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
