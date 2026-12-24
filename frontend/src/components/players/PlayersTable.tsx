import { Fragment } from 'react'
import { usePlayerRows } from '../../hooks/usePlayerRows'
import type { PlayersPage } from '../../hooks/usePlayersPage'
import type { Player, PlayerStatKey } from '../../types/api'
import { Table } from '../../ui'
import { injuryBadgeFor } from '../../utils/injuryBadges'
import { playerTeamLabel, shownStat } from '../../utils/playerList'
import { weekGameCount, weekOpponent } from '../../utils/slateWindow'
import InjuryBadge from '../InjuryBadge'
import { MatchupCell, MatchupExpandRow } from '../MatchupDisplay'
import PlayerNameLink from '../PlayerNameLink'
import { WeekDayHeading, WeekOpponent } from '../PlayerWeekColumns'
import WaiverClearTag from '../WaiverClearTag'
import '../../pages/Players.css'

/** Stat columns: key, header per game, header for totals. */
const STATS: [PlayerStatKey, string, string][] = [
  ['minutes', 'MPG', 'MIN'],
  ['fg_percentage', 'FG%', 'FG%'],
  ['ft_percentage', 'FT%', 'FT%'],
  ['three_pm', '3PG', '3PM'],
  ['reb', 'RPG', 'REB'],
  ['ast', 'APG', 'AST'],
  ['stl', 'SPG', 'STL'],
  ['blk', 'BPG', 'BLK'],
  ['pts', 'PPG', 'PTS'],
  ['gp', 'GP', 'GP'],
]

function formatStat(player: Player, key: PlayerStatKey, showAverages: boolean) {
  const value = shownStat(player, key, showAverages)
  if (key === 'gp') return value
  if (key === 'fg_percentage' || key === 'ft_percentage') return `${(value * 100).toFixed(4)}%`
  return value.toFixed(showAverages ? 2 : 0)
}

/** Desktop Players table: season stats with tonight's matchup, or the days of the schedule view. */
export function PlayersTable({
  players, teamMap, showAverages, matchupMap, injuryBadges, integerMode, tableMode, scheduleHorizon, selectedSlateDate, schedule,
}: PlayersPage) {
  const { rows, sort, setSort, expanded, toggleExpanded, weekDays, opponents } = usePlayerRows({ players, schedule, scheduleHorizon, showAverages, teamMap })
  const showSchedule = tableMode === 'schedule'
  const sortBy = (key: string) => setSort({ key, dir: sort?.key === key && sort.dir === 'desc' ? 'asc' : 'desc' })
  const arrow = (key: string) => sort?.key === key && (sort.dir === 'asc' ? '↑' : '↓')

  return (
    <Table size="own" head="own" box={false} className="player-table">
      <thead>
        <tr>
          <th onClick={() => sortBy('player_name')}>Name {arrow('player_name')}</th>
          <th onClick={() => sortBy('pro_team')}>NBA Team {arrow('pro_team')}</th>
          <th>Pos</th>
          <th onClick={() => sortBy('team_id')}>Team {arrow('team_id')}</th>
          {showSchedule ? (
            <>
              {weekDays.map(day => (
                <th key={day.date} className={`week-day${day.date === selectedSlateDate ? ' week-day-selected' : ''}`}>
                  <WeekDayHeading day={day} />
                </th>
              ))}
              <th className="week-day week-games" onClick={() => sortBy('week_games')}>
                Games {arrow('week_games')}
              </th>
            </>
          ) : (
            <>
              {STATS.map(([key, perGame, total]) => (
                <th key={key} onClick={() => sortBy(key)}>{showAverages ? perGame : total} {arrow(key)}</th>
              ))}
            </>
          )}
          {!showSchedule && <th>Matchup</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((player) => {
          const matchup = matchupMap.get(player.player_name)
          const isExpanded = expanded.has(player.player_name)
          const noData = player.has_data === false
          return (
            <Fragment key={player.player_id ?? player.player_name}>
              <tr>
                <td><PlayerNameLink name={player.player_name} playerId={player.player_id} /> <InjuryBadge info={injuryBadgeFor(injuryBadges, player.player_name)} /></td>
                <td>{player.pro_team}</td>
                <td>{player.positions.join(', ')}</td>
                <td>
                  {playerTeamLabel(player, teamMap)}
                  {player.status === 'WAIVERS' && <> <WaiverClearTag clearsAt={player.waiver_clears_at} /></>}
                </td>
                {showSchedule ? (
                  <>
                    {weekDays.map(day => (
                      <td key={day.date} className={`text-center${day.date === selectedSlateDate ? ' week-day-selected' : ''}`}>
                        <WeekOpponent opponent={weekOpponent(opponents, player.pro_team, day.date)} />
                      </td>
                    ))}
                    <td className="text-center font-semibold">{weekGameCount(opponents, player.pro_team, weekDays)}</td>
                  </>
                ) : noData ? (
                  <td
                    colSpan={STATS.length}
                    className="text-center italic text-faint"
                    title="Not available for a custom range — try Last 7/15/30/Season"
                  >
                    No data for this range
                  </td>
                ) : (
                  <>
                    {STATS.map(([key]) => <td key={key}>{formatStat(player, key, showAverages)}</td>)}
                  </>
                )}
                {!showSchedule && (
                  <td>
                    <MatchupCell
                      matchup={matchup}
                      isExpanded={isExpanded}
                      onToggle={() => toggleExpanded(player.player_name)}
                      playerStats={player.stats}
                    />
                  </td>
                )}
              </tr>
              {!showSchedule && isExpanded && matchup && (
                <MatchupExpandRow matchup={matchup} colSpan={4 + STATS.length + 1} integerMode={integerMode} />
              )}
            </Fragment>
          )
        })}
      </tbody>
    </Table>
  )
}
