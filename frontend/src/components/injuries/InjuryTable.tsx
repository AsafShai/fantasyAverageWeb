import { memo, useState } from 'react';
import { Link } from 'react-router';
import type { InjuryRecord } from '../../types/injury';
import { useIsBelowSm } from '../../hooks/useIsBelowSm';
import { injuryRecordKey } from '../../utils/injuryBadges';
import { fmtTimestamp, parseGameParts, sortInjuries, useDepthChartTeamId, type InjurySortDir, type InjurySortKey } from './injuryFormat';
import { useInjuryTeamAbbr, type InjuryPlayerIdLookup } from './injuryVisualHooks';
import { InjuryPlayerPhoto, InjuryTeamLogo } from './injuryVisuals';
import './injuryVisuals.css';
import { Select, Card, SortHeader, Button, Table } from '../../ui'

const STATUS_STYLES: Record<string, string> = {
  'Out': 'bg-chip-red text-on-chip-red',
  'Questionable': 'bg-chip-yellow text-on-chip-yellow',
  'Doubtful': 'bg-chip-orange text-on-chip-orange',
  'Probable': 'bg-chip-blue text-on-chip-blue',
  'Available': 'bg-chip-green text-on-chip-green',
};

function statusStyle(status: string): string {
  return STATUS_STYLES[status] ?? 'bg-sunken-2 text-ink-3';
}

type SortKey = InjurySortKey;
type SortDir = InjurySortDir;

const SORT_MARK = { up: '↑', down: '↓', idle: '↕', className: 'ml-0.5', idleClassName: 'text-ghost' };

function RosterLink({ team, teamId }: { team: string; teamId: string }) {
  return (
    <Link
      to={`/nba-teams?team=${encodeURIComponent(teamId)}`}
      aria-label={`${team} roster`}
      title={`${team} roster`}
      className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md border border-line-blue bg-surface px-2 py-1 text-xs font-semibold text-link-strong shadow-sm transition-colors hover:border-focus hover:bg-row-blue active:translate-y-px active:bg-chip-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      Roster
    </Link>
  );
}

interface Props {
  records: InjuryRecord[];
  totalCount: number;
  playerIdFor?: InjuryPlayerIdLookup;
  recentlyUpdated?: ReadonlyMap<string, number>;
}

function InjuryTable({ records, totalCount, playerIdFor, recentlyUpdated }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('last_update');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const depthChartTeamId = useDepthChartTeamId();
  const teamAbbr = useInjuryTeamAbbr();
  // Only the layout that shows is built: building both took twice as long.
  const cards = useIsBelowSm();

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  const sorted = sortInjuries(records, sortKey, sortDir);

  if (totalCount === 0) {
    return <div className="text-center py-16 text-faint text-sm">No injury data available</div>;
  }
  if (records.length === 0) {
    return <div className="text-center py-16 text-faint text-sm">No results match your filters</div>;
  }

  const thSortClass = 'whitespace-nowrap hover:text-ink-3';

  return (
    <>
      {/* Desktop table */}
      {!cards && <Table aria-label="Injuries" size="lg" lines tall boxClassName="hidden sm:block rounded-lg border border-line">
        <thead>
          <tr>
            <SortHeader active={sortKey === 'team'} dir={sortDir} onSort={() => handleSort('team')} mark={SORT_MARK} className={thSortClass}>Team</SortHeader>
            <SortHeader active={sortKey === 'gameTime'} dir={sortDir} onSort={() => handleSort('gameTime')} mark={SORT_MARK} className={thSortClass}>Game Time</SortHeader>
            <th scope="col" className="whitespace-nowrap">Matchup</th>
            <th scope="col" className="whitespace-nowrap">Player</th>
            <SortHeader active={sortKey === 'status'} dir={sortDir} onSort={() => handleSort('status')} mark={SORT_MARK} className={thSortClass}>Status</SortHeader>
            <th scope="col" className="whitespace-nowrap">Injury</th>
            <SortHeader active={sortKey === 'last_update'} dir={sortDir} onSort={() => handleSort('last_update')} mark={SORT_MARK} className={thSortClass}>Last Update</SortHeader>
          </tr>
        </thead>
        <tbody className="bg-surface">
          {sorted.map(r => {
              const key = injuryRecordKey(r);
            const { gameTime, matchup } = parseGameParts(r);
            const teamId = depthChartTeamId(r.team);
            return (
              <tr
                  key={key}
                  data-recently-updated={recentlyUpdated?.has(key) || undefined}
                  className="inj-arrival-row hover:bg-sunken"
                >
                <td className="whitespace-nowrap">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <InjuryTeamLogo abbr={teamAbbr(r.team)} />
                    <span className="font-medium text-ink-2">{r.team}</span>
                    {teamId && <RosterLink team={r.team} teamId={teamId} />}
                  </span>
                </td>
                <td className="text-ink-4 whitespace-nowrap">{gameTime || '—'}</td>
                <td className="text-ink-4 whitespace-nowrap">{matchup || '—'}</td>
                <th scope="row" className="ui-row-name text-ink-2 whitespace-nowrap py-2">
                    <span className="inline-flex items-center gap-2.5">
                      <InjuryPlayerPhoto name={r.player} playerId={playerIdFor?.(r.player, r.team)} />
                      {r.player}
                    </span>
                  </th>
                <td>
                  <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold ${statusStyle(r.status)}`}>
                    {r.status}
                  </span>
                </td>
                <td className="text-ink-4">{r.injury || '—'}</td>
                <td className="text-muted whitespace-nowrap text-xs">{fmtTimestamp(r.last_update)}</td>
              </tr>
            );
          })}
        </tbody>
      </Table>}

      {cards && <>
      {/* Mobile sort controls */}
      <div className="sm:hidden flex items-center gap-2 mb-2">
        <span className="text-xs text-muted shrink-0">Sort by:</span>
        <Select
          aria-label="Sort by"
          value={sortKey}
          onChange={e => {
            const key = e.target.value as SortKey;
            setSortKey(key);
            setSortDir(key === 'last_update' ? 'desc' : 'asc');
          }}
          className="flex-1 dark:text-ink-3"
        >
          <option value="last_update">Last Update</option>
          <option value="gameTime">Game Time</option>
        </Select>
        <Button size="bare"
          onClick={() => setSortDir(d => d === 'asc' ? 'desc' : 'asc')}
          aria-label={sortDir === 'asc' ? 'Sorted ascending, reverse' : 'Sorted descending, reverse'}
          className="shrink-0 bg-surface px-2 py-1.5 text-sm"
        >
          {sortDir === 'asc' ? '↑' : '↓'}
        </Button>
      </div>

      {/* Mobile cards */}
      <div className="sm:hidden flex flex-col gap-2 w-full">
        {sorted.map(r => {
          const key = injuryRecordKey(r);
          const { gameTime, matchup } = parseGameParts(r);
          const gameDisplay = [gameTime, matchup].filter(Boolean).join(' ');
          const teamId = depthChartTeamId(r.team);
          return (
            <Card
              look="outlined"
              key={key}
              data-recently-updated={recentlyUpdated?.has(key) || undefined}
              className="inj-arrival-row inj-arrival-legacy-card px-3 py-2.5 shadow-sm w-full min-w-0"
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <InjuryPlayerPhoto name={r.player} playerId={playerIdFor?.(r.player, r.team)} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink-2 text-sm truncate">{r.player}</p>
                  <p className="mt-0.5 inline-flex min-w-0 items-center gap-2 text-xs text-muted">
                    <InjuryTeamLogo abbr={teamAbbr(r.team)} />
                    <span className="truncate">{r.team}</span>
                    {teamId && <RosterLink team={r.team} teamId={teamId} />}
                  </p>
                  {gameDisplay && (
                    <p className="text-xs text-faint mt-0.5 truncate">{gameDisplay}</p>
                  )}
                </div>
                <span className={`shrink-0 inline-flex px-2 py-0.5 rounded-full text-xs font-semibold ${statusStyle(r.status)}`}>
                  {r.status}
                </span>
              </div>
              <div className="flex items-end justify-between mt-1 gap-2">
                {r.injury
                  ? <p className="text-xs text-ink-4 break-words">{r.injury}</p>
                  : <span />
                }
                {r.last_update && (
                  <p className="text-xs text-faint shrink-0 text-right">{fmtTimestamp(r.last_update)}</p>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      </>}
    </>
  );
}

// Typing in the search box redraws the page on every key; the rows only change after the pause.
export default memo(InjuryTable);
