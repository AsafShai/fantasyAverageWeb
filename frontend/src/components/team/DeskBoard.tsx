import { useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import type { BoardRow, TeamBoard } from '../../hooks/useTeamBoard'
import type { TeamDetailPage } from '../../hooks/useTeamDetailPage'
import type { PlayerMatchup } from '../../types/api'
import { nbaTeamLogoUrl } from '../../utils/nbaImages'
import { formatSlateDate } from '../../utils/slateWindow'
import { STAT_KEYS, STAT_NAME, statLabel, type SortKey, type StatKey } from '../../utils/teamBoard'
import { slateVolume } from '../../utils/teamNights'
import { ariaSort, Checkbox, cx, SortButton, Table } from '../../ui'
import InjuryBadge from '../InjuryBadge'
import { NbaTeamLogo } from '../NbaTeamSelect'
import { PlayerHeadshot } from '../PlayerHeadshot'
import PlayerNameLink from '../PlayerNameLink'
import { BoxScoreLink, DayGame, LiveClock, MatchupButton, MoveTag, NbaCount, NextNights, NextNightsHead, SlotTag, StatText, ZButton } from './boardParts'

export interface BoardActions {
  /** Opens the matchup and projection of a player's game. */
  onMatchup: (matchup: PlayerMatchup) => void
  /** Opens the Z of every category; `anchor` is the row it belongs to. */
  onZ: (row: BoardRow | 'team', anchor: HTMLElement) => void
}

interface DeskBoardProps extends BoardActions {
  t: TeamDetailPage
  board: TeamBoard
  rows: BoardRow[]
  /** The player picked in the moves line. */
  lit: number | null
  /** Choosing who counts in the team's average. */
  picking: boolean
}

const ROW_OF = 'tr'

/** Shares of the table's width, one list per view. */
const STAT_WIDTH: Record<'night' | 'period', number[]> = {
  night: [5.3, 3.7, 4.4, 5.6, 5.6, 4.2, 4.2, 4.2, 4.2, 4.2, 4.2],
  period: [5.4, 4.7, 4.7, 6.2, 6.2, 4.6, 4.6, 4.6, 4.6, 4.6, 4.8],
}

function widths(view: TeamDetailPage['view'], days: number): number[] {
  if (view === 'night') return [4.4, 22, 11, ...STAT_WIDTH.night, 13.2]
  if (view === 'period') return [4.4, 22, 5.2, 4.2, ...STAT_WIDTH.period, 13.2]
  if (view === 'ahead') return [4.4, 22.4, 5.4, 5.4, 20, ...Array<number>(days).fill(42 / days)]
  return [4.4, 22.4, ...Array<number>(days).fill(68 / days), 5.2]
}

/** The players table on a computer: as tall as the page, its heading stays under the site's bar. */
export function DeskBoard({ t, board, rows, lit, picking, onMatchup, onZ }: DeskBoardProps) {
  const { view, sort, onSort, games } = t
  const { head } = board
  const stats = view === 'night' || view === 'period'
  const days = view === 'schedule' ? board.scheduleDays : view === 'ahead' ? board.nextDays : []
  const cols = widths(view, days.length)
  const filled = rows.filter(row => row.player).length

  const sortable = (key: SortKey, label: string, children: ReactNode, below?: ReactNode, className?: string) => {
    const dir = sort?.key === key ? sort.dir : null
    return (
      <th key={key} scope="col" aria-sort={ariaSort(dir)} className={className}>
        <SortButton dir={dir} className="mr-tm-th" title={`Sort by ${label}`} onClick={() => onSort(key)}>
          <span className="mr-tm-th-k">{children}{dir && <span aria-hidden="true">{dir === 'desc' ? ' ▼' : ' ▲'}</span>}</span>
          {below}
        </SortButton>
      </th>
    )
  }

  const statHead = (key: StatKey) => {
    if (key !== 'z') {
      const total = head.cells?.[key]
      return sortable(key, STAT_NAME[key], statLabel(key, view), total && <span className="mr-tm-tot"><StatText cell={total} /></span>)
    }
    const dir = sort?.key === 'z' ? sort.dir : null
    return (
      <th key="z" scope="col" aria-sort={ariaSort(dir)}>
        <SortButton dir={dir} className="mr-tm-th" title="Sort by Z score" onClick={() => onSort('z')}>
          <span className="mr-tm-th-k">Z{dir && <span aria-hidden="true">{dir === 'desc' ? ' ▼' : ' ▲'}</span>}</span>
        </SortButton>
        {head.z != null && (
          <span className="mr-tm-tot">
            <ZButton z={head.z} live={head.live} label={head.title} onClick={head.explain && (() => openTeam())} />
          </span>
        )}
      </th>
    )
  }
  const [corner, setCorner] = useState<HTMLElement | null>(null)
  const openTeam = () => { if (corner) onZ('team', corner) }

  return (
    <Table
      size="own" head="own" aria-label="Players" data-testid="team-board"
      boxClassName="mr-tm-desk-box" className={cx('mr-tm-desk-table', `mr-view-${view}`, days.length > 14 && 'mr-many')}
      style={{ '--rows': filled } as CSSProperties}
    >
      <colgroup>
        {cols.map((width, i) => <col key={i} style={{ width: `${width}%` }} className={view === 'period' && i === cols.length - 1 ? 'mr-tm-wide' : undefined} />)}
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="mr-tm-c-slot">{picking ? 'Counts' : 'Slot'}</th>
          <th scope="col" className="mr-tm-c-who" ref={setCorner}>
            <span className="mr-tm-corner">
              <b>{head.title}</b>
              {head.explain
                ? <button type="button" className="mr-tm-corner-note" aria-label={`${head.title}, ${head.note}: show the Z of every category`} onClick={openTeam}>{head.note}</button>
                : <span>{head.note}</span>}
            </span>
          </th>
          {view === 'night' && <th scope="col" className="mr-tm-c-game">Game</th>}
          {view === 'period' && sortable('rank', 'league rank', 'Rank')}
          {view === 'period' && sortable('gp', 'games played', 'GP', head.gp != null && <span className="mr-tm-tot">{head.gp}</span>)}
          {stats && STAT_KEYS.map(statHead)}
          {stats && <th scope="col" className={cx('mr-tm-c-next', view === 'period' && 'mr-tm-wide')}><NextNightsHead days={board.nextDays} /></th>}
          {view === 'ahead' && (
            <>
              {sortable('rank_last_15', 'rank over the last 15 days', 'L15', <span className="mr-tm-th-k">rank</span>)}
              {sortable('rank_season', 'rank over the season', 'SZN', <span className="mr-tm-th-k">rank</span>)}
              <th scope="col" className="mr-tm-c-game mr-tm-tonight-col">
                <span className="mr-tm-corner">
                  <span className="mr-tm-th-k">{formatSlateDate(t.night, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                  <b>{board.playingOn(t.night)} play</b>
                </span>
              </th>
            </>
          )}
          {days.map(day => (
            <th key={day.date} scope="col">
              <button type="button" className="mr-tm-th" onClick={() => t.pickNight(day.date)} title={`Open ${formatSlateDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' })}`}>
                <span className="mr-tm-th-k">{day.weekday} {Number(day.date.slice(8))}</span>
                <span className="mr-tm-tot">{board.playingOn(day.date)}</span>
                {view === 'schedule' && <NbaCount count={t.slates.get(day.date) ?? 0} volume={slateVolume(t.slates.get(day.date) ?? 0)} />}
              </button>
            </th>
          ))}
          {view === 'schedule' && sortable('games', `games in these ${days.length} days`, 'Games')}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => {
          const { player } = row
          const bench = row.bench && !rows[i - 1]?.bench && !sort && i > 0
          if (!player) {
            return (
              <tr key={row.key} className="mr-tm-row-empty">
                <td className="mr-tm-c-slot"><SlotTag slot={row.slot} empty /></td>
                <th scope="row" className="mr-tm-c-who">Empty</th>
                <td colSpan={cols.length - (view === 'period' ? 3 : 2)} />
                {view === 'period' && <td className="mr-tm-wide" />}
              </tr>
            )
          }
          const openRow = row.explain && ((event: MouseEvent<HTMLElement>) => {
            if ((event.target as Element).closest('a, button, input, label') || window.getSelection()?.toString()) return
            onZ(row, event.currentTarget)
          })
          return (
            <tr
              key={row.key}
              data-testid="team-row"
              className={cx(
                bench && 'mr-tm-first-bench', openRow && 'mr-tm-opens', !row.counted && 'mr-tm-skipped',
                lit !== null && player.id === lit && 'mr-tm-lit', (row.note || row.out) && 'mr-tm-idle',
              )}
              onClick={openRow ?? undefined}
            >
              <td className="mr-tm-c-slot">
                {picking ? (
                  <Checkbox className="mr-tm-check" checked={row.counted} disabled={!row.cells} aria-label={`Count ${player.name} in the team's numbers`} onChange={() => t.toggleCounted(player.name)} />
                ) : <SlotTag slot={row.slot} />}
              </td>
              <th scope="row" className="mr-tm-c-who">
                <span className="mr-tm-who">
                  <PlayerHeadshot playerId={player.id} size={34} teamLogo={logo(player.team)} />
                  <span>
                    <PlayerNameLink name={player.name} playerId={player.id} className="mr-tm-pname" />
                    <span className="mr-tm-who-sub">
                      <span>{[player.team, player.positions.join(', ')].filter(Boolean).join(' · ')}</span>
                      <MoveTag move={player.move} />
                      {player.injury && <InjuryBadge info={player.injury} className="px-1.5 py-px text-3xs" />}
                    </span>
                  </span>
                </span>
              </th>
              {view === 'night' && <td className="mr-tm-c-game"><NightGameCell row={row} onMatchup={onMatchup} /></td>}
              {view === 'period' && <td>{row.rank == null ? <span className="mr-tm-none">–</span> : `#${row.rank}`}</td>}
              {view === 'period' && <td>{row.gp || <span className="mr-tm-none">0</span>}</td>}
              {stats && !row.cells && <td colSpan={STAT_KEYS.length} className="mr-tm-c-note">{view === 'period' && row.note}</td>}
              {stats && row.cells && STAT_KEYS.map(key => (
                <td key={key}>
                  {key === 'z' ? (
                    <ZButton
                      z={row.z} live={row.live} label={player.name}
                      onClick={row.explain && (event => onZ(row, event.currentTarget.closest<HTMLElement>(ROW_OF) ?? event.currentTarget))}
                    />
                  ) : (
                    <span className={cx('mr-tm-stat', row.live && 'mr-soft', row.cells?.[key]?.sub && 'mr-two')} style={row.heat[key]}><StatText cell={row.cells?.[key]} /></span>
                  )}
                </td>
              ))}
              {stats && <td className={cx('mr-tm-c-next', view === 'period' && 'mr-tm-wide')}><NextNights games={games} team={player.team} days={board.nextDays} /></td>}
              {view === 'ahead' && (
                <>
                  <td className="mr-tm-rank-cell">{row.ranks.last_15 == null ? <span className="mr-tm-none">–</span> : `#${row.ranks.last_15}`}</td>
                  <td className="mr-tm-rank-cell">{row.ranks.season == null ? <span className="mr-tm-none">–</span> : `#${row.ranks.season}`}</td>
                  <td className={cx('mr-tm-c-game', row.game && (row.out ? 'mr-tm-out-cell' : 'mr-tm-plays'))}><AheadGameCell row={row} onMatchup={onMatchup} /></td>
                </>
              )}
              {days.map(day => <td key={day.date} className="mr-tm-c-day"><DayGame games={games} team={player.team} date={day.date} /></td>)}
              {view === 'schedule' && <td className="mr-tm-rank-cell">{row.games}</td>}
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}

const logo = (team: string) => (team && team !== 'FA' ? nbaTeamLogoUrl(team, 64) : null)

/** The player's game that night: opponent, score, and why he has no numbers. */
function NightGameCell({ row, onMatchup }: { row: BoardRow; onMatchup: BoardActions['onMatchup'] }) {
  const { game, note, next } = row
  if (!game) {
    return (
      <span className="mr-tm-no-game">
        <span>{note ?? 'No game'}</span>
        {next && <span className="mr-tm-game-sub">Next: {next}</span>}
      </span>
    )
  }
  const reason = note === 'Not started' && game.result ? null : note
  return (
    <span className="mr-tm-game-cell">
      <NbaTeamLogo abbr={game.opponent} size={20} />
      <span>
        <BoxScoreLink game={game} className="mr-tm-vs">{game.title}{game.b2b && <i className="mr-tm-b2b">B2B</i>}</BoxScoreLink>
        <span className="mr-tm-game-sub">{[game.result, reason].filter(Boolean).join(' · ')}</span>
        {game.clock && <LiveClock clock={game.clock} />}
        <MatchupButton row={row} onOpen={onMatchup} />
      </span>
    </span>
  )
}

/** The game of a night still to come. */
function AheadGameCell({ row, onMatchup }: { row: BoardRow; onMatchup: BoardActions['onMatchup'] }) {
  const { game } = row
  if (!game) return <span className="mr-tm-no-game">No game</span>
  return (
    <span className="mr-tm-game-cell">
      <NbaTeamLogo abbr={game.opponent} size={20} />
      <span>
        <span className="mr-tm-vs">{game.title}{game.b2b && <i className="mr-tm-b2b">B2B</i>}</span>
        <span className="mr-tm-game-sub">{game.result}</span>
      </span>
      <MatchupButton row={row} onOpen={onMatchup} />
    </span>
  )
}
