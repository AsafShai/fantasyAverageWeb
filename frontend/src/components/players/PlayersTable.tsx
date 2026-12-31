import { Fragment, useMemo } from 'react'
import { usePlayerRows } from '../../hooks/usePlayerRows'
import type { PlayersPage } from '../../hooks/usePlayersPage'
import type { Player, PlayerStatKey } from '../../types/api'
import { ariaSort, MemoRow, RowGap, SortButton, Table, useRowWindow } from '../../ui'
import { bestCat, RANK_LABELS } from '../../utils/bestCat'
import { injuryBadgeFor } from '../../utils/injuryBadges'
import { playerTeamLabel, shownStat } from '../../utils/playerList'
import { waiverClear } from '../../utils/waiverClear'
import { weekGameCount, weekOpponent } from '../../utils/slateWindow'
import { versus } from '../../utils/teamNights'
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
  const columnCount = 4 + (showSchedule ? weekDays.length + 1 : STATS.length + 1)
  // What each column shows, to keep it as wide as with every row drawn.
  const texts = useMemo(() => {
    const list: ((p: Player) => string)[] = [
      p => p.player_name,
      p => {
        const injury = injuryBadgeFor(injuryBadges, p.player_name)
        return injury ? `${p.player_name} ${injury.source === 'espn' ? 'ESPN ' : ''}${injury.status}` : ''
      },
      p => p.pro_team,
      p => p.positions.join(', '),
      p => playerTeamLabel(p, teamMap),
      p => {
        const clear = p.status === 'WAIVERS' ? waiverClear(p.waiver_clears_at) : null
        return clear ? `${playerTeamLabel(p, teamMap)} Clears ${clear.when}` : ''
      },
    ]
    if (showSchedule) {
      list.push(...weekDays.map(day => (p: Player) => weekOpponent(opponents, p.pro_team, day.date) ?? ''))
    } else {
      list.push(...STATS.map(([key]) => (p: Player) => (p.has_data === false ? '' : String(formatStat(p, key, showAverages)))))
      list.push(p => {
        const matchup = matchupMap.get(p.player_name)
        if (!matchup) return ''
        const [cat, rank] = bestCat(matchup.def_ranks, p.stats)
        return `${versus({ opponent: matchup.opponent, home: matchup.is_home })} ${RANK_LABELS[cat]} #${rank}`
      })
    }
    return list
  }, [injuryBadges, teamMap, showSchedule, weekDays, opponents, showAverages, matchupMap])
  const view = useRowWindow(rows, {
    rowKey: p => String(p.player_id ?? p.player_name),
    texts,
    isOpen: p => !showSchedule && expanded.has(p.player_name) && matchupMap.has(p.player_name),
  })
  const sortBy = (key: string) => setSort({ key, dir: sort?.key === key && sort.dir === 'desc' ? 'asc' : 'desc' })
  // The whole cell sorts for the mouse; the button in it is for the keyboard.
  const heading = (key: string, label: string, className?: string) => {
    const dir = sort?.key === key ? sort.dir : null
    return (
      <th key={key} scope="col" aria-sort={ariaSort(dir)} className={className} onClick={() => sortBy(key)}>
        <SortButton dir={dir}>{label} {dir && <span aria-hidden="true">{dir === 'asc' ? '↑' : '↓'}</span>}</SortButton>
      </th>
    )
  }

  // Everything a row shows besides its player.
  const shown = [showSchedule, showAverages, teamMap, matchupMap, injuryBadges, opponents, weekDays, selectedSlateDate, expanded]
  const row = (player: Player, extra?: object) => {
    const matchup = matchupMap.get(player.player_name)
    const isExpanded = expanded.has(player.player_name)
    const noData = player.has_data === false
    return (
      <tr {...extra}>
        <th scope="row" className="ui-row-name"><PlayerNameLink name={player.player_name} playerId={player.player_id} /> <InjuryBadge info={injuryBadgeFor(injuryBadges, player.player_name)} /></th>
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
    )
  }

  return (
    <Table aria-label="Players" size="own" head="own" box={false} className="player-table" {...view.tableProps}>
      <thead>
        <tr>
          {heading('player_name', 'Name')}
          {heading('pro_team', 'NBA Team')}
          <th scope="col">Pos</th>
          {heading('team_id', 'Team')}
          {showSchedule ? (
            <>
              {weekDays.map(day => (
                <th scope="col" key={day.date} className={`week-day${day.date === selectedSlateDate ? ' week-day-selected' : ''}`}>
                  <WeekDayHeading day={day} />
                </th>
              ))}
              {heading('week_games', 'Games', 'week-day week-games')}
            </>
          ) : (
            <>
              {STATS.map(([key, perGame, total]) => heading(key, showAverages ? perGame : total))}
            </>
          )}
          {!showSchedule && <th scope="col">Matchup</th>}
        </tr>
      </thead>
      <tbody {...view.bodyProps}>
        {view.parts.map((part) => {
          if (!('index' in part)) return <RowGap key={part.id} height={part.space} row={part.row} colSpan={columnCount} />
          const player = rows[part.index]
          const matchup = matchupMap.get(player.player_name)
          return (
            <Fragment key={player.player_id ?? player.player_name}>
              <MemoRow draw={() => row(player, view.rowProps(part.index))} deps={[player, part.index, view.rowProps(part.index)?.['aria-rowindex'], ...shown]} />
              {!showSchedule && expanded.has(player.player_name) && matchup && (
                <MatchupExpandRow matchup={matchup} colSpan={4 + STATS.length + 1} integerMode={integerMode} />
              )}
            </Fragment>
          )
        })}
        {view.samples.map(i => (
          <Fragment key={`sample-${rows[i].player_id ?? rows[i].player_name}`}>
            <MemoRow draw={() => row(rows[i], { 'aria-hidden': true, 'data-gap': 'true', style: { visibility: 'collapse' } })} deps={[rows[i], ...shown]} />
          </Fragment>
        ))}
      </tbody>
    </Table>
  )
}
