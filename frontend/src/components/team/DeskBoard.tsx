import { useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import type { BoardRow, TeamBoard } from '../../hooks/useTeamBoard'
import type { TeamDetailPage } from '../../hooks/useTeamDetailPage'
import type { PlayerMatchup } from '../../types/api'
import { injuryBadgeTitle } from '../../utils/injuryBadges'
import { formatSlateDate } from '../../utils/slateWindow'
import { splitName, STAT_KEYS, STAT_NAME, statLabel, type SortKey, type StatKey } from '../../utils/teamBoard'
import { slateVolume } from '../../utils/teamNights'
import { ariaSort, Checkbox, cx, InjuryMark, SortButton, Table } from '../../ui'
import { NbaTeamLogo } from '../NbaTeamSelect'
import PlayerNameLink from '../PlayerNameLink'
import { BoxScoreLink, DayGame, GameAhead, LiveClock, MoveTag, NbaCount, NextNights, NextNightsHead, OnCourt, PlayerPhoto, SlotTag, StatText, StatValue, ZButton } from './boardParts'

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
  night: [5.3, 3.7, 4.4, 5.9, 5.7, 4.2, 4.2, 4.2, 4.2, 4.2, 4.2],
  period: [5.4, 5.3, 4.7, 6.6, 6.6, 4.6, 4.6, 4.6, 4.6, 4.6, 4.8],
}

function widths(view: TeamDetailPage['view'], days: number): number[] {
  if (view === 'night') return [4.4, 19, 12.4, ...STAT_WIDTH.night, 14]
  if (view === 'period') return [4.4, 18.2, 4.9, 3.9, ...STAT_WIDTH.period, 14]
  if (days > 7) return [4, 15, 4.6, 4.6, 12.4, ...Array<number>(days).fill(53.6 / days), 5.8]
  return [4.4, 19, 5.6, 5.6, 18.7, ...Array<number>(days).fill(41 / days), 5.7]
}

/** A name breaks between words and after a hyphen; one long word (Wembanyama) has to fit whole. */
const longestWord = (name: string) => Math.max(...name.split(/[\s-]/).map(word => word.length))

/** The players table on a computer: as tall as the page, its heading stays under the site's bar. */
export function DeskBoard({ t, board, rows, lit, picking, onMatchup, onZ }: DeskBoardProps) {
  const { view, sort, onSort, games } = t
  const { head } = board
  const stats = view === 'night' || view === 'period'
  const days = view === 'ahead' ? board.nextDays : []
  const cols = widths(view, days.length)
  // What a narrow window goes without: the next nights beside the numbers, the last two of the week ahead.
  const nextClass = view === 'period' ? 'mr-tm-wide' : 'mr-tm-roomy'
  const filled = rows.filter(row => row.player).length

  const sortable = (key: SortKey, label: string, children: ReactNode, below?: ReactNode, off = false) => {
    const dir = sort?.key === key ? sort.dir : null
    return (
      <th key={key} scope="col" aria-sort={ariaSort(dir)} className={cx(off && 'mr-tm-punted')}>
        <SortButton dir={dir} className="mr-tm-th" title={off ? `Sort by ${label}. Punted: it does not count in the Z` : `Sort by ${label}`} onClick={() => onSort(key)}>
          <span className="mr-tm-th-k">{children}{dir && <span aria-hidden="true">{dir === 'desc' ? ' ▼' : ' ▲'}</span>}</span>
          {below}
          {off && <span className="sr-only">punted</span>}
        </SortButton>
      </th>
    )
  }

  const statHead = (key: StatKey) => {
    if (key !== 'z') {
      const total = head.cells?.[key]
      return sortable(key, STAT_NAME[key], statLabel(key, view), total && <span className="mr-tm-tot"><StatText cell={total} /></span>, board.punted.has(key))
    }
    const dir = sort?.key === 'z' ? sort.dir : null
    return (
      <th key="z" scope="col" aria-sort={ariaSort(dir)}>
        <SortButton dir={dir} className="mr-tm-th" title="Sort by Z score" onClick={() => onSort('z')}>
          <span className="mr-tm-th-k">Z{dir && <span aria-hidden="true">{dir === 'desc' ? ' ▼' : ' ▲'}</span>}</span>
        </SortButton>
        {head.z != null && (
          <span className="mr-tm-tot">
            <ZButton z={head.z} label={head.title} onClick={head.explain && (() => openTeam())} />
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
      boxClassName="mr-tm-desk-box" className={cx('mr-tm-desk-table', `mr-view-${view}`, days.length > 7 && 'mr-two-weeks')}
      style={{ '--rows': filled } as CSSProperties}
    >
      <colgroup>
        {cols.map((width, i) => <col key={i} style={{ width: `${width}%` }} className={stats && i === cols.length - 1 ? nextClass : undefined} />)}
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
          {stats && <th scope="col" className={cx('mr-tm-c-next', nextClass)}><NextNightsHead days={board.nextDays} /></th>}
          {view === 'ahead' && (
            <>
              {sortable('rank_last_15', 'rank over the last 15 days', 'L15', <span className="mr-tm-th-k">rank</span>)}
              {sortable('rank_season', 'rank over the season', 'SZN', <span className="mr-tm-th-k">rank</span>)}
              <th scope="col" className="mr-tm-c-game mr-tm-tonight-col">
                <span className="mr-tm-corner">
                  <span className="mr-tm-th-k">{formatSlateDate(t.night, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                  <b>{board.playingOn(t.night)} play {t.gamesReady && <NbaCount count={t.slates.get(t.night) ?? 0} volume={slateVolume(t.slates.get(t.night) ?? 0)} />}</b>
                </span>
              </th>
            </>
          )}
          {days.map(day => (
            <th key={day.date} scope="col">
              <button type="button" className="mr-tm-th" onClick={() => t.pickNight(day.date)} title={`Open ${formatSlateDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' })}`}>
                <span className="mr-tm-th-k">{day.weekday} {Number(day.date.slice(8))}</span>
                <span className="mr-tm-tot">{board.playingOn(day.date)}</span>
                {t.gamesReady && <NbaCount count={t.slates.get(day.date) ?? 0} volume={slateVolume(t.slates.get(day.date) ?? 0)} />}
              </button>
            </th>
          ))}
          {view === 'ahead' && <th scope="col" className="mr-tm-games" title="Games on this night and the ones after it"><span className="mr-tm-th-k">Games</span><br /><span className="mr-tm-th-k">{days.length + 1} days</span></th>}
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
                <td colSpan={cols.length - 2 - (stats ? 1 : 0)} />
                {stats && <td className={nextClass} />}
              </tr>
            )
          }
          const { first, last } = splitName(player.name)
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
                lit !== null && player.id === lit && 'mr-tm-lit', ((row.note && !row.onCourt) || row.out) && 'mr-tm-idle',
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
                  <PlayerPhoto row={row} size={days.length > 7 ? 26 : 34} />
                  <span>
                    <span className="mr-tm-who-sub">{[first, player.team, player.positions.join(',\u00a0')].filter(Boolean).join(' · ')}</span>
                    <span className="mr-tm-who-last">
                      <PlayerNameLink name={player.name} playerId={player.id} className={cx('mr-tm-pname', last.length > 14 && 'mr-s', longestWord(last) > 9 && 'mr-long-word')}>
                        <span className="sr-only">{first} </span>{last}
                      </PlayerNameLink>
                      {player.injury && <InjuryMark status={player.injury.status} source={player.injury.source} title={injuryBadgeTitle(player.injury)} returnDate={player.injury.return_date} player={player.name} />}
                      <MoveTag move={player.move} />
                      {row.onCourt && <OnCourt />}
                    </span>
                  </span>
                </span>
              </th>
              {view === 'night' && (row.soon
                ? <td colSpan={1 + STAT_KEYS.length} className={aheadCell(row)}><AheadGameCell row={row} onMatchup={onMatchup} /></td>
                : <td className="mr-tm-c-game"><NightGameCell row={row} /></td>)}
              {view === 'period' && <td>{row.rank == null ? <span className="mr-tm-none">–</span> : `#${row.rank}`}</td>}
              {view === 'period' && <td>{row.gp || <span className="mr-tm-none">0</span>}</td>}
              {stats && !row.cells && !row.soon && <td colSpan={STAT_KEYS.length} className="mr-tm-c-note">{view === 'period' && row.note}</td>}
              {stats && row.cells && STAT_KEYS.map(key => (
                <td key={key} className={cx(board.punted.has(key) && 'mr-tm-punted')}>
                  {key === 'z' ? (
                    <ZButton
                      z={row.z} label={player.name}
                      onClick={row.explain && (event => onZ(row, event.currentTarget.closest<HTMLElement>(ROW_OF) ?? event.currentTarget))}
                    />
                  ) : (
                    <StatValue row={row} stat={key} night={t.night} />
                  )}
                </td>
              ))}
              {stats && <td className={cx('mr-tm-c-next', nextClass)}><NextNights games={games} team={player.team} days={board.nextDays} /></td>}
              {view === 'ahead' && (
                <>
                  <td className="mr-tm-rank-cell">{row.ranks.last_15 == null ? <span className="mr-tm-none">–</span> : `#${row.ranks.last_15}`}</td>
                  <td className="mr-tm-rank-cell">{row.ranks.season == null ? <span className="mr-tm-none">–</span> : `#${row.ranks.season}`}</td>
                  <td className={aheadCell(row)}><AheadGameCell row={row} onMatchup={onMatchup} /></td>
                </>
              )}
              {days.map(day => <td key={day.date} className="mr-tm-c-day"><DayGame games={games} team={player.team} date={day.date} /></td>)}
              {view === 'ahead' && <td className="mr-tm-rank-cell">{row.games}</td>}
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}


/** The player's game that night: opponent, score, and why he has no numbers. */
function NightGameCell({ row }: { row: BoardRow }) {
  const { game, note, next } = row
  if (!game) {
    return (
      <span className="mr-tm-no-game">
        <span>{note ?? 'No game'}</span>
        {next && <span className="mr-tm-game-sub">Next: {next}</span>}
      </span>
    )
  }
  // Beside the opponent: after the score it would reach the numbers.
  const [, score, overtime] = /^(.*?)(?: (\d?OT))?$/.exec(game.result) ?? ['', game.result]
  return (
    <span className="mr-tm-game-cell">
      <NbaTeamLogo abbr={game.opponent} size={20} />
      <span>
        <BoxScoreLink game={game} className={cx('mr-tm-vs', game.b2b && 'mr-b2b')}>{game.title}{overtime && <i className="mr-tm-ot">{overtime}</i>}</BoxScoreLink>
        <span className="mr-tm-game-sub">{[score, note].filter(Boolean).join(' · ')}</span>
        {game.clock && <LiveClock clock={game.clock} />}
      </span>
    </span>
  )
}

const aheadCell = (row: BoardRow) => cx('mr-tm-c-game mr-tm-tonight-cell', row.soon && (row.out ? 'mr-tm-out-cell' : 'mr-tm-plays'))

/** A game still to come. */
function AheadGameCell({ row, onMatchup }: { row: BoardRow; onMatchup: BoardActions['onMatchup'] }) {
  const { game } = row
  if (!game) return <span className="mr-tm-no-game">No game</span>
  return (
    <GameAhead row={row} onOpen={onMatchup}>
      <span className="mr-tm-game-cell">
        <NbaTeamLogo abbr={game.opponent} size={20} />
        <span>
          <span className={cx('mr-tm-vs', game.b2b && 'mr-b2b')}>{game.title}</span>
          <span className="mr-tm-game-sub">{game.result || 'Not started'}</span>
        </span>
      </span>
    </GameAhead>
  )
}
