import { Fragment } from 'react'
import type { TeamDetailPage } from '../../hooks/useTeamDetailPage'
import { ariaSort, Checkbox, SortButton, Table, spokenSign } from '../../ui'
import { injuryBadgeFor } from '../../utils/injuryBadges'
import { rosterScheduleCellClass } from '../../utils/rosterScheduleTone'
import { isBackToBackGameDay, weekGameCount, weekOpponent } from '../../utils/slateWindow'
import { nameCellWrapClass, wrapFriendlyName } from '../../utils/wrapName'
import InjuryBadge from '../InjuryBadge'
import { PlayerHeadshot } from '../PlayerHeadshot'
import PlayerNameLink from '../PlayerNameLink'
import { SlotPill } from '../rosterDay/rosterDayCells'
import { WeekDayHeading, WeekOpponent } from '../PlayerWeekColumns'

/** Value columns after the rank, in the order of rosterStatColumns. */
const VALUE_COLUMNS = [
  'usg_pct', 'minutes', 'fg_percentage', 'fgm', 'fga', 'ft_percentage', 'ftm', 'fta', 'three_pm', 'reb', 'ast', 'stl', 'blk', 'pts', 'gp',
] as const
const isPercentage = (key: string) => key === 'fg_percentage' || key === 'ft_percentage'

/** Desktop roster table of the Team page: Stats and Schedule. Daily is RosterDayView. */
export function TeamRosterTable({ t }: { t: TeamDetailPage }) {
  return (
    <Table aria-label="Roster" size="lg" head="own" boxClassName="mr-tm-table-wrap" className="border-separate border-spacing-0 [&_th]:border-b [&_td]:border-b [&_th]:border-line-card [&_td]:border-line-card">
      <thead className="sticky top-0 z-20 bg-sunken">
        <tr>
          {t.columns.map((column) => (
            <th
              scope="col"
              key={column.key}
              aria-sort={column.sortable !== false ? ariaSort(t.sortBy === column.key ? t.sortOrder : null) : undefined}
              onClick={column.sortable !== false ? () => t.handleSort(column.key) : undefined}
              className={`text-${column.align} text-xs font-medium text-muted uppercase tracking-wider ${
                column.sortable !== false ? 'cursor-pointer hover:bg-sunken-2' : ''
              } transition-colors duration-150 ${
                column.key === 'player_name' ? 'sticky left-0 z-10 border-r border-line-card bg-sunken' : ''
              } ${
                t.showSchedule && column.day?.date === t.scheduleSpotlightDate ? 'mr-tm-spot' : ''
              }`}
            >
              {column.key === 'include' ? (
                <div className="flex flex-col items-center justify-center gap-1">
                  <span className="text-xs font-medium text-muted uppercase">Include</span>
                  <Checkbox
                    checked={t.allIncluded}
                    onChange={t.toggleAllPlayers}
                    className="mr-tm-check"
                    aria-label="Include all players"
                    title="Toggle all players"
                  />
                </div>
              ) : 'day' in column && column.day ? (
                <button
                  type="button"
                  className="flex w-full items-center justify-center rounded px-1 py-0.5 text-muted transition-colors hover:bg-sunken-2"
                  onClick={() => t.setScheduleFocusDate(column.day!.date)}
                >
                  <WeekDayHeading day={column.day} />
                </button>
              ) : (
                <div className={`flex items-center ${column.align === 'right' ? 'justify-end' : column.align === 'center' ? 'justify-center' : ''}`}>
                  {column.sortable === false ? column.label : (
                    <SortButton dir={t.sortBy === column.key ? t.sortOrder : null} aria-label={spokenSign(column.label)} className="flex items-center">
                      {column.label}
                      {t.sortBy === column.key && (
                        <span aria-hidden="true" className="ml-1">
                          {t.sortOrder === 'asc' ? '↑' : '↓'}
                        </span>
                      )}
                    </SortButton>
                  )}
                </div>
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="bg-surface">
        {t.sortedPlayers.map((player, idx) => {
          const noData = player.has_data === false
          return (
            <Fragment key={idx}>
              <tr className="hover:bg-sunken">
                <td className="whitespace-nowrap text-faint">
                  <SlotPill slot={player.lineup_slot} />
                </td>
                {!t.showSchedule && (
                <td className="whitespace-nowrap text-center text-base">
                  <Checkbox
                    checked={!noData && t.isPlayerIncluded(player.player_name)}
                    disabled={noData}
                    onChange={() => t.togglePlayerInclusion(player.player_name)}
                    className="mr-tm-check"
                    aria-label={`Include ${player.player_name}`}
                    title={noData ? 'Excluded from average — no data for this range' : undefined}
                  />
                </td>
                )}
                <th scope="row" className={`ui-row-name ${nameCellWrapClass(player.player_name)} font-medium text-ink sticky left-0 z-10 border-r border-line-card bg-surface`}>
                  <span className="inline-flex items-center gap-2">
                    <PlayerHeadshot playerId={player.player_id} />
                    <PlayerNameLink name={wrapFriendlyName(player.player_name)} playerId={player.player_id} />
                  </span>
                </th>
                {!t.showSchedule && (
                  <td className="whitespace-nowrap align-top text-ink-4">
                    <InjuryBadge info={injuryBadgeFor(t.injuryBadges, player.player_name)} />
                  </td>
                )}
                <td className="whitespace-nowrap text-muted">{player.positions.join(', ')}</td>
                <td className="whitespace-nowrap text-muted">{player.pro_team}</td>
                {t.showSchedule ? (
                  <>
                    {t.weekDays.map(day => {
                      const b2b = isBackToBackGameDay(t.opponents, player.pro_team, day.date)
                      return (
                      <td
                        key={day.date}
                        className={`whitespace-nowrap text-center text-ink ${rosterScheduleCellClass(day.date === t.scheduleSpotlightDate, b2b)}`}
                      >
                        <WeekOpponent opponent={weekOpponent(t.opponents, player.pro_team, day.date)} />
                      </td>
                      )
                    })}
                    <td className="whitespace-nowrap text-center font-semibold text-ink">
                      {weekGameCount(t.opponents, player.pro_team, t.weekDays)}
                    </td>
                  </>
                ) : noData ? (
                  <td
                    className="text-center italic text-faint"
                    colSpan={t.statColumns.length}
                    title="Not available for a custom range — try Last 7/15/30/Season"
                  >
                    No data for this range
                  </td>
                ) : (
                  <>
                    <td className="whitespace-nowrap text-right text-muted font-mono text-xs">
                      {player.player_id != null
                        ? t.rosterStatMeta.rankByPlayerId.get(player.player_id) ?? '—'
                        : '—'}
                    </td>
                    {VALUE_COLUMNS.map(key => (
                      <td key={key} className="whitespace-nowrap text-right text-ink" style={t.rosterStatCellStyle(player, key)}>
                        {key === 'usg_pct' ? t.formatUsg(player) : key === 'gp' ? player.stats.gp : t.formatStat(player.stats[key], player.stats.gp, isPercentage(key))}
                      </td>
                    ))}
                  </>
                )}
              </tr>
            </Fragment>
          )
        })}
        <tr className="mr-tm-avg">
          <td className="whitespace-nowrap text-link-strong">-</td>
          {!t.showSchedule && (
            <td className="whitespace-nowrap text-center text-base">
              <span className="text-link">-</span>
            </td>
          )}
          <td className="sticky left-0 z-10 border-r border-r-line-card font-bold whitespace-nowrap">
            {t.showAverages ? 'Avg' : 'Total'} ({t.periodLabel})
          </td>
          {!t.showSchedule && (
            <td className="whitespace-nowrap text-link-strong">—</td>
          )}
          <td className="whitespace-nowrap text-link-strong">
            {`${t.showStats ? t.playersForAverage.length : t.includedCount} players`}
          </td>
          <td className="whitespace-nowrap text-link-strong">-</td>
          {t.showSchedule ? (
            <>
              {t.weekDays.map(day => (
                <td key={day.date} className={`whitespace-nowrap ${day.date === t.scheduleSpotlightDate ? 'mr-tm-spot' : ''}`} />
              ))}
              <td className="whitespace-nowrap text-title-blue" />
            </>
          ) : (
            <>
              <td className="whitespace-nowrap text-right text-link-strong">—</td>
              <td className="whitespace-nowrap text-right text-link-strong">—</td>
              {VALUE_COLUMNS.map(key => key !== 'usg_pct' && (
                <td key={key} className="whitespace-nowrap text-right text-title-blue">
                  {key === 'gp' ? t.teamAverage.gp
                    : isPercentage(key) ? <>{t.formatNumber(t.teamAverage[key] * 100)}%</>
                      : t.formatStat(t.teamAverage[key], t.showAverages ? 1 : t.teamAverage.gp)}
                </td>
              ))}
            </>
          )}
        </tr>
      </tbody>
    </Table>
  )
}
