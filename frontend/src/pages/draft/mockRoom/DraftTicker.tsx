import { useState, useEffect, useMemo, type RefObject } from 'react'
import { formatClock } from './roomShared'
import { teamLabel, tickerPickNumbers, type MockSession } from '../../../utils/mockDraft'
import { draftTeamForPick } from '../../../utils/adp'

/** The clock and the strip of picks at the top of the mock draft room. */

export function ClockFace({
  deadlineMs,
  frozenSec,
  done,
  unlimited,
  className,
}: {
  deadlineMs: number | null
  frozenSec: number | null
  done: boolean
  unlimited: boolean
  className?: string
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (deadlineMs == null || done) return
    const id = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(id)
  }, [deadlineMs, done])
  if (done) return <span className={className}>—</span>
  if (unlimited && deadlineMs == null && frozenSec == null) return <span className={className}>∞</span>
  const seconds = deadlineMs != null ? Math.max(0, (deadlineMs - now) / 1000) : frozenSec
  if (seconds == null) return <span className={className}>—</span>
  return <span className={className}>{formatClock(seconds)}</span>
}

function TickerCell({
  pick,
  session,
  pickNow,
  done,
  userTurn,
  currentRef,
}: {
  pick: number
  session: MockSession
  pickNow: number
  done: boolean
  userTurn: boolean
  currentRef?: RefObject<HTMLDivElement | null>
}) {
  const team = draftTeamForPick(pick, session.teams, session.threeRr)
  const made = session.picks[pick - 1]
  const current = !done && pick === pickNow
  const roundStart = (pick - 1) % session.teams === 0
  return (
    <div className="flex">
      {roundStart ? (
        <div className="flex items-center justify-center w-14 shrink-0 text-3xs font-bold uppercase text-muted border-r border-line">
          R{Math.floor((pick - 1) / session.teams) + 1}
        </div>
      ) : null}
      <div
        ref={current ? currentRef : undefined}
        className={`w-28 shrink-0 px-2 py-2 border-r border-line ${
          current && userTurn
            ? 'bg-accent text-white'
            : current
              ? 'bg-chip-blue'
              : team === session.userTeam
                ? 'bg-tint-blue'
                : ''
        }`}
      >
        <div className={`text-3xs font-semibold ${current && userTurn ? 'text-on-accent-soft' : 'text-muted'}`}>
          PICK {pick}
        </div>
        <div className="text-xs font-semibold truncate">{teamLabel(team, session.userTeam)}</div>
        <div className={`text-2xs truncate ${current && userTurn ? 'text-on-accent-soft' : 'text-muted'}`}>
          {made
            ? session.players[made.playerId]?.name ?? 'Picked'
            : current
              ? userTurn
                ? 'Your pick'
                : 'On the clock'
              : ''}
        </div>
      </div>
    </div>
  )
}

export function TickerTrack({
  session,
  pickNow,
  total,
  done,
  userTurn,
  currentRef,
  windowed = false,
}: {
  session: MockSession
  pickNow: number
  total: number
  done: boolean
  userTurn: boolean
  currentRef: RefObject<HTMLDivElement | null>
  windowed?: boolean
}) {
  const picks = useMemo(
    () => tickerPickNumbers(total, pickNow, done, windowed),
    [total, pickNow, done, windowed],
  )
  return (
    <div className="flex min-w-max">
      {picks.map((pick) => (
        <TickerCell
          key={pick}
          pick={pick}
          session={session}
          pickNow={pickNow}
          done={done}
          userTurn={userTurn}
          currentRef={currentRef}
        />
      ))}
    </div>
  )
}
