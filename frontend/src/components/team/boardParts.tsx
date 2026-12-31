import { useState, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { BoardGame, BoardRow } from '../../hooks/useTeamBoard'
import type { PlayerMatchup } from '../../types/api'
import { bestCat, RANK_LABELS } from '../../utils/bestCat'
import { formatSlateDate, isBackToBackGameDay, type WeekScheduleDay } from '../../utils/slateWindow'
import { zText, zTone, type StatCell, type StatKey } from '../../utils/teamBoard'
import { gameOn, versus, type NbaGames } from '../../utils/teamNights'
import { cx } from '../../ui'
import { ON_COURT } from '../../ui/tones'
import { NbaTeamLogo } from '../NbaTeamSelect'
import { PlayerHeadshot } from '../PlayerHeadshot'
import { nbaTeamLogoUrl } from '../../utils/nbaImages'

/** Pieces of the players table that the desktop and the phone share. */

export function SlotTag({ slot, empty = false }: { slot: string; empty?: boolean }) {
  return (
    <span className={cx('mr-tm-slot', empty ? 'mr-empty' : slot === 'IR' ? 'mr-ir' : slot === 'BE' && 'mr-be')} title={slot === 'IR' ? 'Injured reserve' : slot === 'BE' ? 'Bench' : undefined}>
      {slot}
    </span>
  )
}

/** Added or dropped that night. */
export function MoveTag({ move }: { move: 'Added' | 'Dropped' | null }) {
  if (!move) return null
  return (
    <span
      className={`mr-pill mr-square mr-tm-move-tag ${move === 'Added' ? 'mr-pill-added' : 'mr-pill-out'}`}
      title={move === 'Added' ? 'First day on this roster' : 'Last day on this roster'}
    >
      {move}
    </span>
  )
}

export function StatText({ cell }: { cell: StatCell | undefined }) {
  if (!cell) return <span className="mr-tm-none">–</span>
  return (
    <>
      <span>{cell.text}</span>
      {cell.sub && <span className="mr-tm-shots">{cell.sub}</span>}
    </>
  )
}

/**
 * One number of a player. While his game is on it lights up and fades when an
 * update changes it. Not usage: that moves with every play of his team, also
 * while he sits.
 */
export function StatValue({ row, stat, night }: { row: BoardRow; stat: StatKey; night: string }) {
  const cell = row.cells?.[stat]
  const text = `${cell?.text} ${cell?.sub}`
  const [seen, setSeen] = useState({ text, night, changes: 0 })
  // Another night's number is not a change.
  if (seen.night !== night) setSeen({ text, night, changes: 0 })
  else if (seen.text !== text) setSeen({ text, night, changes: row.live && stat !== 'usg_pct' ? seen.changes + 1 : 0 })
  return (
    // The key starts the light again when the number changes twice in a row.
    <span key={seen.changes} className={cx('mr-tm-stat', row.live && 'mr-soft', cell?.sub && 'mr-two', seen.changes > 0 && 'mr-tm-flash')} style={row.heat[stat]}>
      <StatText cell={cell} />
    </span>
  )
}

/** A Z that opens the Z of every category. Coloured like everywhere on the site, also while the game is on. */
export function ZButton({ z, label, onClick }: {
  z: number | null
  /** Whose Z it is. */
  label: string
  onClick?: ((event: MouseEvent<HTMLElement>) => void) | null
}) {
  if (z == null) return <span className="mr-tm-none">–</span>
  const cls = `mr-tm-z mr-${zTone(z)}`
  if (!onClick) return <span className={cls}>{zText(z)}</span>
  return (
    <button type="button" className={cls} aria-haspopup="dialog" aria-label={`${label}: Z ${zText(z)}. Show every category`} onClick={onClick}>
      {zText(z)}
    </button>
  )
}

/**
 * A game still to come, and the category to like most in that opponent: "BLK #29 ›".
 * The whole cell opens the matchup and the projection.
 */
export function GameAhead({ row, onOpen, children }: { row: BoardRow; onOpen: (matchup: PlayerMatchup) => void; children: ReactNode }) {
  const { matchup, player, game } = row
  if (!matchup || !player) return <span className="mr-tm-ahead">{children}</span>
  const [category, rank] = bestCat(matchup.def_ranks)
  const name = RANK_LABELS[category]
  return (
    <button
      type="button"
      className="mr-tm-ahead"
      aria-haspopup="dialog"
      aria-label={`${player.name} against ${[matchup.opponent, game?.result].filter(Boolean).join(', ')}: ${name} defense ranks ${rank} of 30. Show the matchup and projection`}
      onClick={() => onOpen(matchup)}
    >
      {children}
      <span className={`mr-tm-matchup ${rank >= 21 ? 'mr-up' : rank <= 10 ? 'mr-down' : 'mr-even'}`}>{name} #{rank} <span aria-hidden="true">›</span></span>
    </button>
  )
}

/** The game's box score, when there is one to open. */
export function BoxScoreLink({ game, className, children }: { game: BoardGame; className?: string; children: ReactNode }) {
  if (!game.href) return <span className={className}>{children}</span>
  return <Link to={game.href} className={className} aria-label={`Box score, ${game.title}`} title="Box score">{children}</Link>
}

export function LiveClock({ clock, dot = true }: { clock: string; dot?: boolean }) {
  return <span className="mr-tm-clock">{dot && <i aria-hidden="true" />}{clock}</span>
}

/** His photo with his NBA team, and a ring around it while he is on the floor. */
export function PlayerPhoto({ row, size }: { row: BoardRow; size: number }) {
  const { player, onCourt } = row
  return (
    <PlayerHeadshot
      playerId={player?.id} size={size} className={onCourt ? `mr-tm-on ${ON_COURT.text}` : undefined}
      teamLogo={player?.team && player.team !== 'FA' ? nbaTeamLogoUrl(player.team, 64) : null}
    />
  )
}

/** On the floor right now. The phone has room for the first word, in front of the clock. */
export function OnCourt({ short = false }: { short?: boolean }) {
  return <span className={cx('mr-tm-oncourt', ON_COURT.text)} title="On the court now"><i aria-hidden="true" className={ON_COURT.dot} />On{short ? <span className="sr-only"> the court</span> : ' court'}</span>
}

const dayName = (date: string) => formatSlateDate(date, { weekday: 'long', month: 'short', day: 'numeric' })

/** What a screen reader hears for a day, and the tooltip. */
function dayText(games: NbaGames, team: string, date: string) {
  const game = gameOn(games, team, date)
  return `${dayName(date)}: ${game ? `${versus(game)}${isBackToBackGameDay(games, team, date) ? ', back-to-back' : ''}` : 'no game'}`
}

/** One day of the schedule: logo and opponent, with an orange line on a back-to-back. */
export function DayGame({ games, team, date }: { games: NbaGames; team: string; date: string }) {
  const game = gameOn(games, team, date)
  if (!game) return <span className="mr-tm-day-off"><i aria-hidden="true" /><span className="sr-only">No game</span></span>
  return (
    <span className={cx('mr-tm-day-on', isBackToBackGameDay(games, team, date) && 'mr-b2b')} title={dayText(games, team, date)}>
      <NbaTeamLogo abbr={game.opponent} size={20} />
      <span>{versus(game)}</span>
    </span>
  )
}

/** The next seven nights as logos only. */
export function NextNights({ games, team, days }: { games: NbaGames; team: string; days: WeekScheduleDay[] }) {
  if (games.size === 0) return null
  return (
    <span className="mr-tm-next">
      {days.map(({ date }) => {
        const game = gameOn(games, team, date)
        return (
          <span key={date} className={cx(game && isBackToBackGameDay(games, team, date) && 'mr-b2b')} title={dayText(games, team, date)}>
            {game ? <NbaTeamLogo abbr={game.opponent} size={19} /> : <i aria-hidden="true" />}
            <span className="sr-only">{dayText(games, team, date)}</span>
          </span>
        )
      })}
    </span>
  )
}

export function NextNightsHead({ days }: { days: WeekScheduleDay[] }) {
  return (
    <>
      <span className="mr-tm-next-title">Next 7 nights <B2bKey /></span>
      <span className="mr-tm-next" aria-hidden="true">
        {days.map(day => <span key={day.date}>{day.weekday.slice(0, 1)}</span>)}
      </span>
    </>
  )
}

export function B2bKey() {
  return <span className="mr-tm-b2bkey" title="Orange line: back-to-back"><i aria-hidden="true" />b2b</span>
}

/** "12 NBA", coloured by volume like the Schedule page. */
export function NbaCount({ count, volume }: { count: number; volume: 'none' | 'low' | 'normal' | 'high' }) {
  const words = { none: 'no games', low: 'a light night', normal: 'a normal night', high: 'a big night' }[volume]
  return <span className={`mr-tm-nba mr-${volume}`} title={`${count} NBA games: ${words}`}>{count}<i> NBA</i></span>
}
