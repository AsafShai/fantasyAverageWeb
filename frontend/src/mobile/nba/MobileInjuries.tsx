import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import type { InjuryBadgeInfo, InjuryRecord, StoredNotification } from '../../types/injury'
import { injuryBadgeTitle, injuryRecordKey, sortEspnBadges } from '../../utils/injuryBadges'
import {
  fmtTimestamp, formatNotification, notificationIcon, parseGameParts, sortInjuries, useDepthChartTeamId,
  type InjurySortDir, type InjurySortKey,
} from '../../components/injuries/injuryFormat'
import { useInjuryTeamAbbr, type InjuryPlayerIdLookup } from '../../components/injuries/injuryVisualHooks'
import { InjuryPlayerPhoto, InjuryTeamLogo } from '../../components/injuries/injuryVisuals'
import '../../components/injuries/injuryVisuals.css'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import { MultiSelectSheet } from '../today/MultiSelectSheet'
import { Segmented, SelectSheet, StatusPill } from '../../ui'
import './nba.css'

export type InjuryScope = 'all' | 'teams' | 'players'

export interface InjuryFiltersState {
  search: string
  teams: string[]
  statuses: string[]
}

// The last two are ESPN's statuses, for players today's NBA report does not cover.
const STATUSES = ['Out', 'Questionable', 'Doubtful', 'Probable', 'Available', 'Day-To-Day', 'Suspended']

const SORTS: { value: InjurySortKey; label: string }[] = [
  { value: 'last_update', label: 'Last Update' },
  { value: 'gameTime', label: 'Game Time' },
  { value: 'status', label: 'Status' },
  { value: 'team', label: 'Team' },
]

interface MobileInjuriesProps {
  loading: boolean
  error: string | null
  records: InjuryRecord[]
  filteredRecords: InjuryRecord[]
  recentlyUpdated: ReadonlyMap<string, number>
  notifications: StoredNotification[]
  lastReportTime: string | null
  filters: InjuryFiltersState
  onFilters: (filters: InjuryFiltersState) => void
  teamOptions: string[]
  teamsDisabled: boolean
  teamsPlaceholder: string
  /** Scope control shows only when a team is picked ("Select my team"). */
  scopes: { id: InjuryScope; label: string; hint: string }[] | null
  scope: InjuryScope
  onScope: (scope: InjuryScope) => void
  rosterError: boolean
  teamsError: boolean
  rosterLoading: boolean
  playerIdFor: InjuryPlayerIdLookup
  /** Today's players the NBA report does not cover, with ESPN's status. */
  espnBadges?: InjuryBadgeInfo[]
}

/**
 * Injury report on a phone (step 5): Notifications folded with their count,
 * search + last report time, whose injuries (All / My players' teams / My
 * players), status and team pickers, Sort by + direction, then one card per
 * player with the status pill and the Roster link. State stays in pages/Injuries.
 */
export default function MobileInjuries(props: MobileInjuriesProps) {
  const { loading, error, records, filteredRecords, recentlyUpdated, notifications, lastReportTime, filters, onFilters, teamOptions, teamsDisabled, teamsPlaceholder, scopes, scope, onScope, rosterError, teamsError, rosterLoading, playerIdFor, espnBadges = [] } = props
  const [sortKey, setSortKey] = useState<InjurySortKey>('last_update')
  const [sortDir, setSortDir] = useState<InjurySortDir>('desc')
  const depthChartTeamId = useDepthChartTeamId()
  const teamAbbr = useInjuryTeamAbbr()
  const sorted = useMemo(() => sortInjuries(filteredRecords, sortKey, sortDir), [filteredRecords, sortKey, sortDir])
  const hint = scopes?.find((s) => s.id === scope)?.hint

  return (
    <div className="mr-root mr-page" data-testid="mobile-injuries">
      <div className="mr-nba-head">
        <h1 className="mr-h1">Injury Report</h1>
        <span className="mr-meta">Live NBA injury statuses - updates streamed in real-time. Times shown in your local timezone.</span>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} />
      ) : (
        <>
          <details className="mr-card mr-nba-notes">
            <summary>
              <span className="mr-h2">Notifications</span>
              {notifications.length > 0 && <span className="mr-count">{notifications.length}</span>}
            </summary>
            {notifications.length === 0 ? (
              <p className="mr-meta">No notifications yet</p>
            ) : (
              <ul className="mr-nba-note-list">
                {notifications.map((n) => (
                  <li key={n.id}>
                    <span aria-hidden="true">{notificationIcon(n.type)}</span>
                    <span>
                      <span className="mr-nba-note-text">{formatNotification(n)}</span>
                      <span className="mr-meta">{fmtTimestamp(n.timestamp)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </details>

          <div className="mr-nba-row">
            <input
              type="search"
              className="mr-nba-search"
              placeholder="Search player..."
              aria-label="Search player"
              value={filters.search}
              onChange={(e) => onFilters({ ...filters, search: e.target.value })}
            />
            {lastReportTime && (
              <span className="mr-meta mr-nba-nowrap">
                Last report: {new Date(lastReportTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>

          {scopes && (
            <div className="mr-nba-stack">
              <Segmented
                label="Whose injuries to show"
                options={scopes.map((s) => ({ value: s.id, label: s.label }))}
                value={scope}
                onChange={onScope}
                className="mr-nba-grow-0"
              />
              {hint && <span className="mr-meta">{hint}</span>}
              {rosterError && <span className="mr-meta">Could not load your roster, showing every injury.</span>}
              {teamsError && <span className="mr-meta">Could not load NBA teams, showing every injury.</span>}
              {scope !== 'all' && <span className="mr-meta">Search and filters below apply within your selection above.</span>}
            </div>
          )}

          <div className="mr-nba-row">
            <MultiSelectSheet
              id="injury-status"
              label="statuses"
              title="Statuses"
              options={STATUSES}
              selected={filters.statuses}
              onChange={(statuses) => onFilters({ ...filters, statuses })}
            />
            {teamsDisabled ? (
              <button type="button" className="mr-select" disabled title="Loading team list…">
                <span className="mr-select-label">{teamsPlaceholder}</span>
                <span className="mr-caret" aria-hidden="true">▾</span>
              </button>
            ) : (
              <MultiSelectSheet
                id="injury-team"
                label="teams"
                title="Teams"
                options={teamOptions}
                selected={filters.teams}
                optionLogo={teamAbbr}
                onChange={(teams) => onFilters({ ...filters, teams })}
              />
            )}
          </div>

          <div className="mr-nba-row">
            <span className="mr-meta">Sort by:</span>
            <SelectSheet
              id="injury-sort"
              label="Sort by"
              options={SORTS}
              value={sortKey}
              onChange={(key) => {
                setSortKey(key)
                setSortDir(key === 'last_update' ? 'desc' : 'asc')
              }}
            />
            <button
              type="button"
              className="mr-btn mr-sm mr-nba-sq"
              aria-label="Toggle sort direction"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
            >
              {sortDir === 'asc' ? '↑' : '↓'}
            </button>
          </div>

          {rosterLoading ? (
            <p className="mr-meta">Loading your roster…</p>
          ) : records.length === 0 ? (
            <div className="mr-card mr-nba-empty">No injury data available</div>
          ) : sorted.length === 0 ? (
            <div className="mr-card mr-nba-empty">No results match your filters</div>
          ) : (
            <ul className="mr-nba-inj-list">
              {sorted.map((r) => {
                const key = injuryRecordKey(r)
                const { gameTime, matchup } = parseGameParts(r)
                const game = [gameTime, matchup].filter(Boolean).join(' ')
                const teamId = depthChartTeamId(r.team)
                return (
                  <li
                    key={key}
                    data-recently-updated={recentlyUpdated.has(key) || undefined}
                    className="mr-card mr-nba-inj inj-arrival-row"
                  >
                    <div className="mr-card-head">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <InjuryPlayerPhoto name={r.player} playerId={playerIdFor(r.player, r.team)} size={36} />
                        <b className="mr-nba-inj-name">{r.player}</b>
                      </span>
                      <StatusPill status={r.status}>{r.status}</StatusPill>
                    </div>
                    <span className="mr-meta mr-nba-inj-team">
                      <InjuryTeamLogo abbr={teamAbbr(r.team)} />
                      {r.team}
                      {teamId && (
                        <Link to={`/nba-teams?team=${encodeURIComponent(teamId)}`} className="mr-nba-rtag" aria-label={`${r.team} roster`}>
                          Roster
                        </Link>
                      )}
                    </span>
                    {game && <span className="mr-meta">{game}</span>}
                    <div className="mr-nba-inj-foot">
                      <span>{r.injury}</span>
                      {r.last_update && <span className="mr-meta">{fmtTimestamp(r.last_update)}</span>}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {records.length > 0 && (
            <span className="mr-meta">Showing {filteredRecords.length} of {records.length} player(s)</span>
          )}
          {espnBadges.length > 0 && (
            <details open className="mr-card mr-nba-notes" data-testid="espn-status-section">
              <summary>
                <span className="mr-h2">Not on today's report · ESPN status</span>
                <span className="mr-count">{espnBadges.length}</span>
              </summary>
              <p className="mr-meta">Their team has no game today or hasn't submitted its report yet, so these come from ESPN.</p>
              <ul className="mr-nba-note-list mr-nba-espn-list">
                {sortEspnBadges(espnBadges).map((b) => (
                  <li key={`${b.team}|${b.player}`}>
                    <span className="flex min-w-0 items-center gap-2.5">
                      <InjuryPlayerPhoto name={b.player} playerId={playerIdFor(b.player, b.team)} />
                      <span className="mr-nba-note-text min-w-0 [overflow-wrap:anywhere]">
                        <b>{b.player}</b> <span className="mr-meta">{b.team_name || b.team || 'FA'}</span>
                      </span>
                    </span>
                    <StatusPill status={b.status} source="espn" title={injuryBadgeTitle(b)} returnDate={b.return_date} player={b.player} />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  )
}
