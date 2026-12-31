import type { CSSProperties, MouseEvent, ReactNode, RefObject } from 'react'
import type { BoardRow, TeamBoard } from '../../hooks/useTeamBoard'
import type { TeamDetailPage } from '../../hooks/useTeamDetailPage'
import type { BoardActions } from '../../components/team/DeskBoard'
import {
  BoxScoreLink, DayGame, GameAhead, LiveClock, MoveTag, NbaCount, NextNights, NextNightsHead, OnCourt, PlayerPhoto, SlotTag, StatText, StatValue, ZButton,
} from '../../components/team/boardParts'
import { NbaTeamLogo } from '../../components/NbaTeamSelect'
import PlayerNameLink from '../../components/PlayerNameLink'
import { injuryBadgeTitle } from '../../utils/injuryBadges'
import { formatSlateDate } from '../../utils/slateWindow'
import { splitName, STAT_KEYS, STAT_NAME, statLabel, type SortKey } from '../../utils/teamBoard'
import { slateVolume } from '../../utils/teamNights'
import { ariaSort, Checkbox, cx, InjuryMark, PhoneTable, SortButton } from '../../ui'
import type { SlideAt } from './useSlide'

/*
 * The players on a phone: the player stays, the numbers slide sideways. A table
 * that slides cannot keep its heading under the site's bar, so the heading on
 * screen (`PhoneBoardHead`) is a strip of its own that slides along with it. The
 * table keeps its real heading for screen readers.
 */

/** The player's column, in units of a 412-wide screen like every width here. */
const WHO = 154
const NEXT_7 = 258
const NIGHT = [44, 33, 42, 51, 48, 36, 36, 36, 36, 36, 42]
const PERIOD = [50, 42, 44, 58, 53, 40, 42, 40, 38, 38, 44]
const DAY = 37

function columnWidths(t: TeamDetailPage, board: TeamBoard): number[] {
  if (t.view === 'night') return [...NIGHT, NEXT_7]
  if (t.view === 'period') return [...PERIOD, NEXT_7]
  if (t.view === 'ahead') return [40, 44, 74, ...board.nextDays.map(() => DAY)]
  return board.scheduleDays.map(() => DAY)
}

/** Both strips are as wide as their columns, or as the screen when that is more. */
const stripStyle = (widths: number[]) => ({
  '--cols': [WHO, ...widths].map((w, i) => (i === 0 ? `calc(${w} * var(--u))` : `minmax(calc(${w} * var(--u)), ${w}fr)`)).join(' '),
  '--w': [WHO, ...widths].reduce((sum, w) => sum + w, 0),
} as CSSProperties)

interface PhoneBoardProps extends BoardActions {
  t: TeamDetailPage
  board: TeamBoard
  box: RefObject<HTMLDivElement | null>
  onScroll: () => void
}

/** The heading on screen: the team's line, and a button per column that sorts by it. */
export function PhoneBoardHead({ t, board, box, onScroll, at, onMore, onZ }: Omit<PhoneBoardProps, 'onMatchup'> & {
  /** Where the strip stands: at its start, slid, or all of it fits. */
  at: SlideAt
  onMore: () => void
}) {
  const { view, sort, onSort } = t
  const { head } = board
  const sortable = (key: SortKey, label: string, children: ReactNode, below?: ReactNode) => {
    const dir = sort?.key === key ? sort.dir : null
    return (
      <SortButton key={key} dir={dir} className="mr-tm-ph" aria-label={`Sort by ${label}`} onClick={() => onSort(key)}>
        <span className="mr-tm-th-k">{children}{dir && (dir === 'desc' ? '▼' : '▲')}</span>
        {below}
      </SortButton>
    )
  }
  const days = view === 'schedule' ? board.scheduleDays : view === 'ahead' ? board.nextDays : []
  const stats = view === 'night' || view === 'period'
  return (
    <div className="mr-tm-ph-scroll mr-noscroll" ref={box} onScroll={onScroll} role="group" aria-label="Sort the players">
      <div className={`mr-tm-ph-row mr-view-${view}`} style={stripStyle(columnWidths(t, board))}>
        <div className="mr-tm-ph-who">
          <b>{head.title}</b>
          {at !== 'still' && (
            <button type="button" className="mr-tm-more" onClick={onMore} aria-label={at === 'moved' ? 'Slide back to the first columns' : 'Slide to the last columns'}>
              {at === 'moved' ? '‹ Back' : stats ? 'Next 7 ›' : 'More ›'}
            </button>
          )}
          {head.explain
            ? <button type="button" className="mr-tm-corner-note" aria-label={`${head.title}, ${head.note}: show the Z of every category`} onClick={event => onZ('team', event.currentTarget)}>{head.note}</button>
            : <span>{head.note}</span>}
        </div>
        {stats && STAT_KEYS.map(key => (key === 'z' ? (
          <div key="z" className="mr-tm-ph">
            {sortable('z', STAT_NAME.z, 'Z')}
            {head.z != null && <span className="mr-tm-tot"><ZButton z={head.z} label={head.title} onClick={head.explain && (event => onZ('team', event.currentTarget))} /></span>}
          </div>
        ) : sortable(key, STAT_NAME[key], statLabel(key, view), head.cells?.[key] && <span className="mr-tm-tot"><StatText cell={head.cells[key]} /></span>)))}
        {stats && <div className="mr-tm-ph mr-tm-c-next"><NextNightsHead days={board.nextDays} /></div>}
        {view === 'ahead' && (
          <>
            {sortable('rank_last_15', 'rank over the last 15 days', 'L15', <span className="mr-tm-th-k">rank</span>)}
            {sortable('rank_season', 'rank over the season', 'SZN', <span className="mr-tm-th-k">rank</span>)}
            <div className="mr-tm-ph mr-tm-tonight-col">
              <span className="mr-tm-th-k">{formatSlateDate(t.night, { weekday: 'short' })} {Number(t.night.slice(8))}</span>
              <b>{board.playingOn(t.night)} play</b>
              {t.gamesReady && <NbaCount count={t.slates.get(t.night) ?? 0} volume={slateVolume(t.slates.get(t.night) ?? 0)} />}
            </div>
          </>
        )}
        {days.map(day => (
          <button key={day.date} type="button" className="mr-tm-ph" onClick={() => t.pickNight(day.date)} aria-label={`Open ${formatSlateDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' })}: ${board.playingOn(day.date)} play`}>
            <span className="mr-tm-th-k">{day.weekday} {Number(day.date.slice(8))}</span>
            <span className="mr-tm-tot">{board.playingOn(day.date)}</span>
            {t.gamesReady && <NbaCount count={t.slates.get(day.date) ?? 0} volume={slateVolume(t.slates.get(day.date) ?? 0)} />}
          </button>
        ))}
      </div>
    </div>
  )
}

export function PhoneBoard({ t, board, rows, box, onScroll, lit, picking, onMatchup, onZ }: PhoneBoardProps & {
  rows: BoardRow[]
  lit: number | null
  picking: boolean
}) {
  const { view, sort, games } = t
  const widths = columnWidths(t, board)
  const days = view === 'schedule' ? board.scheduleDays : view === 'ahead' ? board.nextDays : []
  const stats = view === 'night' || view === 'period'
  const benchAt = sort ? -1 : rows.findIndex(row => row.bench)
  const groups = benchAt > 0 ? [rows.slice(0, benchAt), rows.slice(benchAt)] : [rows]

  const heading = (key: SortKey, text: string) => <th key={key} scope="col" aria-sort={ariaSort(sort?.key === key ? sort.dir : null)}><span className="sr-only">{text}</span></th>
  const plain = (key: string, text: string) => <th key={key} scope="col"><span className="sr-only">{text}</span></th>

  const drawRow = (row: BoardRow) => {
    const { player } = row
    if (!player) {
      return (
        <tr key={row.key} className="mr-tm-p-empty">
          <th scope="row" className="mr-tm-p-who"><span className="mr-tm-p-in"><span className="mr-tm-p-face"><SlotTag slot={row.slot} empty /></span><span className="mr-tm-none">Empty</span></span></th>
          <td colSpan={widths.length} />
        </tr>
      )
    }
    const { first, last } = splitName(player.name)
    // A number opens the Z of every category; anywhere else opens the player.
    const onTap = (event: MouseEvent<HTMLTableRowElement>) => {
      const target = event.target as Element
      if (target.closest('a, button, input, label')) return
      if (row.explain && target.closest('td')?.classList.contains('mr-tm-p-stat')) onZ(row, event.currentTarget)
      else event.currentTarget.querySelector<HTMLElement>('.mr-tm-pname')?.click()
    }
    return (
      <tr key={row.key} data-testid="team-row" onClick={onTap} className={cx(((row.note && !row.onCourt) || row.out) && 'mr-tm-idle', !row.counted && 'mr-tm-skipped', lit !== null && player.id === lit && 'mr-tm-lit')}>
        <th scope="row" className="mr-tm-p-who">
          <span className="mr-tm-p-in">
            <span className="mr-tm-p-face">
              <PlayerPhoto row={row} size={33} />
              {picking
                ? <Checkbox className="mr-tm-check" checked={row.counted} disabled={!row.cells} aria-label={`Count ${player.name} in the team's numbers`} onChange={() => t.toggleCounted(player.name)} />
                : <SlotTag slot={row.slot} />}
            </span>
            <span className="mr-tm-p-text">
              <span className="mr-tm-p-first">{first} · {player.positions.join(', ')}</span>
              <span className="mr-tm-p-last">
                <PlayerNameLink name={player.name} playerId={player.id} className={cx('mr-tm-pname', last.length > 16 ? 'mr-xs' : last.length > 12 && 'mr-s')}>
                  <span className="sr-only">{first} </span>{last}
                </PlayerNameLink>
                {player.injury && <InjuryMark status={player.injury.status} source={player.injury.source} title={injuryBadgeTitle(player.injury)} />}
              </span>
              <PlayerLine row={row} view={view} days={days.length} />
              <MoveTag move={player.move} />
            </span>
          </span>
        </th>
        {stats && row.soon && <td colSpan={STAT_KEYS.length} className={cx('mr-tm-p-soon', aheadCell(row))}><PhoneGameAhead row={row} onMatchup={onMatchup} /></td>}
        {stats && !row.cells && !row.soon && <td colSpan={STAT_KEYS.length} className="mr-tm-p-note"><span>{row.note}</span></td>}
        {stats && row.cells && STAT_KEYS.map(key => (
          <td key={key} className="mr-tm-p-stat">
            {key === 'z'
              ? <ZButton z={row.z} label={player.name} onClick={row.explain && (event => onZ(row, event.currentTarget))} />
              : <StatValue row={row} stat={key} night={t.night} />}
          </td>
        ))}
        {stats && <td className="mr-tm-c-next"><NextNights games={games} team={player.team} days={board.nextDays} /></td>}
        {view === 'ahead' && (
          <>
            <td className="mr-tm-rank-cell">{row.ranks.last_15 == null ? <span className="mr-tm-none">–</span> : `#${row.ranks.last_15}`}</td>
            <td className="mr-tm-rank-cell">{row.ranks.season == null ? <span className="mr-tm-none">–</span> : `#${row.ranks.season}`}</td>
            <td className={cx('mr-tm-p-game', aheadCell(row))}>
              {row.game ? <PhoneGameAhead row={row} onMatchup={onMatchup} /> : <span className="mr-tm-none">No game</span>}
            </td>
          </>
        )}
        {days.map(day => <td key={day.date} className="mr-tm-c-day"><DayGame games={games} team={player.team} date={day.date} /></td>)}
      </tr>
    )
  }

  return (
    <PhoneTable
      aria-label="Players" data-testid="team-board" className={`mr-tm-p-table mr-view-${view}`} style={stripStyle(widths)}
      boxClassName="mr-tm-p-box mr-noscroll" box={{ ref: box, onScroll }}
    >
      <colgroup>{[WHO, ...widths].map((width, i) => <col key={i} style={{ width: `calc(${width} * var(--u))` }} />)}</colgroup>
      <thead>
        <tr>
          {plain('who', 'Player')}
          {stats && STAT_KEYS.map(key => heading(key, STAT_NAME[key]))}
          {stats && plain('next', 'Next 7 nights')}
          {view === 'ahead' && <>{heading('rank_last_15', 'Rank, last 15 days')}{heading('rank_season', 'Rank, season')}{plain('game', formatSlateDate(t.night, { weekday: 'long', month: 'long', day: 'numeric' }))}</>}
          {days.map(day => plain(day.date, formatSlateDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' })))}
        </tr>
      </thead>
      <tbody>{groups[0].map(drawRow)}</tbody>
      {groups[1] && (
        <tbody>
          <tr className="mr-tm-p-sec">
            <th scope="colgroup" colSpan={widths.length + 1}><span><b>Bench and IR</b> {groups[1].length} players</span></th>
          </tr>
          {groups[1].map(drawRow)}
        </tbody>
      )}
    </PhoneTable>
  )
}

const aheadCell = (row: BoardRow) => cx('mr-tm-tonight-cell', row.soon && (row.out ? 'mr-tm-out-cell' : 'mr-tm-plays'))

/** A game still to come. */
function PhoneGameAhead({ row, onMatchup }: { row: BoardRow; onMatchup: BoardActions['onMatchup'] }) {
  const { game } = row
  if (!game) return null
  return (
    <GameAhead row={row} onOpen={onMatchup}>
      <b className={game.b2b ? 'mr-b2b' : undefined}><NbaTeamLogo abbr={game.opponent} size={15} />{game.title}</b>
      <span>{game.result || 'Not started'}</span>
    </GameAhead>
  )
}

/** Under the name: the game that night, a period's rank and games, or how many games are ahead. */
function PlayerLine({ row, view, days }: { days: number; row: BoardRow; view: TeamDetailPage['view'] }) {
  const { game, next } = row
  if (view === 'ahead') return <span className="mr-tm-p-sub">{row.games} {row.games === 1 ? 'game' : 'games'} in {days + 1} days</span>
  if (view === 'schedule') return <span className="mr-tm-p-sub">{row.games} {row.games === 1 ? 'game' : 'games'}</span>
  if (view === 'period') return row.gp > 0 ? <span className="mr-tm-p-sub">{row.rank == null ? '' : `#${row.rank} · `}{row.gp} GP</span> : null
  if (row.soon) return null
  if (!game) return next ? <span className="mr-tm-p-sub">Next: {next}</span> : null
  return (
    <>
      <BoxScoreLink game={game} className={cx('mr-tm-p-game-line', game.result.length > 'W 100–100'.length && 'mr-tm-long')}>
        <NbaTeamLogo abbr={game.opponent} size={13} />
        <b className={game.b2b ? 'mr-b2b' : undefined}>{game.title}</b>
        <span>{game.result}</span>
      </BoxScoreLink>
      {(game.clock || row.onCourt) && (
        <span className="mr-tm-now">
          {row.onCourt && <OnCourt short />}
          {game.clock && <LiveClock clock={game.clock} dot={!row.onCourt} />}
        </span>
      )}
    </>
  )
}
