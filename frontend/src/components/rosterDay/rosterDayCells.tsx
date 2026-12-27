import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ACTIVE_SLOT } from '../rosterDay.tones'
import type { RosterDayGame } from '../../types/api'
import { gameLabel, pct, rosterDayBoxHref } from '../../utils/rosterDay'
import { NbaTeamLogo } from '../NbaTeamSelect'

/** Cells and columns the roster-by-day table and cards share. */

/** Team logo and abbreviation, used in the Pro Team and Opp columns. */
export function ProTeamMark({ abbr, size = 16 }: { abbr: string; size?: number }) {
  if (!abbr || abbr === 'FA') return <>{abbr || '—'}</>
  return (
    <span className="inline-flex items-center gap-1.5">
      <NbaTeamLogo abbr={abbr} size={size} />
      <span>{abbr}</span>
    </span>
  )
}

/** Opponent logo and "vs ABBR", linked to that game's box score when the id is known. */
export function OppBoxLink({
  date,
  gameId,
  opponent,
  size = 16,
  className = '',
  children,
}: {
  date: string
  gameId?: string | null
  opponent: string
  size?: number
  className?: string
  children?: ReactNode
}) {
  const body = (
    <>
      <NbaTeamLogo abbr={opponent} size={size} />
      <span className="mq-opp">vs {opponent}</span>
      {children}
    </>
  )
  const href = rosterDayBoxHref(date, gameId)
  const cls = `inline-flex items-center gap-1.5 ${className}`.trim()
  if (!href) return <span className={cls}>{body}</span>
  return (
    <Link
      to={href}
      className={`${cls} text-link hover:underline`}
      aria-label={`Box score vs ${opponent}`}
      title="Box score"
    >
      {body}
    </Link>
  )
}

/** The Slot cell's content: IR pill, active-slot pill, or plain BE. */
export function SlotPill({ slot, activeTitle = 'Active lineup slot' }: { slot?: string | null; activeTitle?: string }) {
  if (slot === 'IR') {
    return <span className="rounded bg-tint-red px-1.5 py-0.5 text-xs font-medium text-danger ring-1 ring-inset ring-line-red" title="Injured reserve">IR</span>
  }
  if (slot && slot !== 'BE') {
    return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${ACTIVE_SLOT}`} title={activeTitle}>{slot}</span>
  }
  return <>{slot ?? '—'}</>
}

/**
 * The player's game on his roster line: the result once it is over, the score
 * and clock while it is on, the tip time before. Hidden scores in no-spoilers mode.
 */
export function GameTag({ game, noSpoilers = false, className = '' }: { game?: RosterDayGame | null; noSpoilers?: boolean; className?: string }) {
  // No spoilers: the line shows the opponent only, as before.
  if (!game || noSpoilers) return null
  const label = gameLabel(game)
  if (!label) return null
  if (game.status === 'live') {
    return (
      <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded bg-chip-emerald px-1.5 py-0.5 text-2xs font-bold text-on-chip-emerald ${className}`} data-testid="roster-game-tag">
        LIVE <span className="font-semibold tabular-nums">{label}</span>
      </span>
    )
  }
  const tone = game.status === 'final' ? 'font-semibold text-ink-3' : 'text-muted'
  return <span className={`whitespace-nowrap text-xs tabular-nums ${tone} ${className}`} data-testid="roster-game-tag">{label}</span>
}

export function Shooting({
  made,
  attempted,
  muted,
}: { made: number; attempted: number; muted: boolean }) {
  return (
    <>
      {pct(made, attempted)}
      <span className={`ml-1.5 text-xs ${muted ? 'text-faint' : 'text-muted'}`}>
        {made}/{attempted}
      </span>
    </>
  )
}
