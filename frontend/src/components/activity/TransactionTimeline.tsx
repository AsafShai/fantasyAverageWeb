import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { ActivityMove } from '../../types/activity'
import { useMyTeam } from '../../context/MyTeamContext'
import { formatDay, localDay } from '../../utils/leagueActivity'
import TransactionBadge from './TransactionBadge'
import TransactionPackage from './TransactionPackage'
import { teamName, type TeamLookup } from './teams'
import './transactions.css'
import './activityLedger.css'

const FLOW_PATHS = {
  in: 'M8 3v10M3 8h10',
  out: 'M3 8h10',
  received: 'M8 2.5v7m-3-3 3 3 3-3M3 9.5V13h10V9.5',
}

function FlowLabel({ direction, children }: { direction: keyof typeof FLOW_PATHS; children: ReactNode }) {
  return (
    <span className="la-ledger-flow">
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={FLOW_PATHS[direction]} />
      </svg>
      <span>{children}</span>
    </span>
  )
}

function TransactionEntry({ move, teams }: { move: ActivityMove; teams: TeamLookup }) {
  const { isMyTeam } = useMyTeam()
  const mySide = isMyTeam(move.team_id)
  const myOtherSide = isMyTeam(move.other_team_id)
  const team = teamName(teams, move.team_id)
  const opponent = move.other_team_id == null ? 'Other team' : teamName(teams, move.other_team_id)
  const isTrade = move.kind === 'trade'
  const when = new Date(move.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const myTeamLabel = <span className="la-ledger-mine">My team</span>

  return (
    <li className="la-ledger-entry" data-trade={isTrade || undefined} data-mine={mySide || myOtherSide || undefined}>
      <div className="la-ledger-meta">
        <TransactionBadge kind={move.kind} />
        <time className="la-meta tabular-nums" dateTime={move.at}>{when}</time>
      </div>
      <div className="la-ledger-body">
        {!isTrade && <div className="la-ledger-team">{team}{mySide && myTeamLabel}</div>}
        <div className="la-packages" data-paired={isTrade || (!!move.added.length && !!move.dropped.length) || undefined}>
          {isTrade ? (
            <>
              <TransactionPackage
                label={<FlowLabel direction="received">{team} received{mySide && myTeamLabel}</FlowLabel>}
                players={move.added}
                tone="side-a"
              />
              <TransactionPackage
                label={<FlowLabel direction="received">{opponent} received{myOtherSide && myTeamLabel}</FlowLabel>}
                players={move.dropped}
                tone="side-b"
              />
            </>
          ) : (
            <>
              {move.added.length > 0 && (
                <TransactionPackage
                  label={<FlowLabel direction="in">{move.kind === 'waiver' ? 'Claimed' : 'Added'}</FlowLabel>}
                  players={move.added}
                  tone={move.kind === 'waiver' ? 'waiver' : 'add'}
                />
              )}
              {move.dropped.length > 0 && (
                <TransactionPackage label={<FlowLabel direction="out">Released</FlowLabel>} players={move.dropped} tone="drop" />
              )}
            </>
          )}
        </div>
      </div>
      {isTrade && (
        <Link className="la-ledger-action" to={`/activity?tab=trades&trade=${encodeURIComponent(move.trade_id ?? move.id)}`}>
          View trade <span aria-hidden="true">→</span>
        </Link>
      )}
    </li>
  )
}

export default function TransactionTimeline({ moves, teams, emptyText }: {
  moves: ActivityMove[]
  teams: TeamLookup
  emptyText: string
}) {
  if (!moves.length) return <p className="la-surface la-ledger-group la-ledger-empty">{emptyText}</p>

  const days: { day: string; moves: ActivityMove[] }[] = []
  for (const move of moves) {
    const day = localDay(move.at)
    const last = days.at(-1)
    if (last?.day === day) last.moves.push(move)
    else days.push({ day, moves: [move] })
  }

  return (
    <div className="la-ledger" role="region" aria-label="Moves">
      {days.map(({ day, moves: entries }) => (
        <section key={day} className="la-surface la-ledger-group">
          <h2 className="la-ledger-day">
            <time dateTime={day}>{formatDay(day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</time>
          </h2>
          <ul className="la-ledger-list" role="list">
            {entries.map(move => <TransactionEntry key={move.id} move={move} teams={teams} />)}
          </ul>
        </section>
      ))}
    </div>
  )
}
