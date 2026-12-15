import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import type { LeagueActivity, PendingTrade } from '../../types/activity'
import { useMyTeam } from '../../context/MyTeamContext'
import { MyTeamMark } from '../MyTeamMark'
import { formatCountdown } from '../../utils/leagueActivity'
import type { TradePreset } from '../../hooks/useTradeState'
import PendingTradeShareButton from './PendingTradeShareButton'
import TransactionBadge from './TransactionBadge'
import TransactionPackage from './TransactionPackage'
import { teamAbbrev, teamLookup, teamName, type TeamLookup } from './teams'

const WEEK_MS = 6 * 24 * 3600_000

// "Mon 10:57 AM" within a few days of now (short enough for a phone column), else "Oct 26, 10:57 AM".
const when = (iso: string | null, now: number) => {
  if (!iso) return '—'
  const d = new Date(iso)
  const near = Math.abs(d.getTime() - now) < WEEK_MS
  return d.toLocaleString('en-US', near
    ? { weekday: 'short', hour: 'numeric', minute: '2-digit' }
    : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

// Re-render every minute so the countdowns stay current.
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])
  return now
}

function Step({ label, value, note, done }: { label: string; value: string; note?: string; done: boolean }) {
  return (
    <div className={`min-w-0 border-t-[3px] pt-2 ${done ? 'border-blue-600 dark:border-blue-400' : 'border-dashed border-gray-300 dark:border-gray-600'}`}>
      <div className="text-xs text-gray-500 dark:text-gray-400">{label}</div>
      <div className="text-sm font-semibold text-gray-900 tabular-nums dark:text-gray-100">{value}</div>
      {note && <div className="text-xs text-gray-500 dark:text-gray-400">{note}</div>}
    </div>
  )
}

// The analyzer compares what each team gives up, so each team's players are
// the ones the other side receives. Rosters still hold them until the trade
// processes, which is why only pending trades get a preview.
function tradePreset(trade: PendingTrade, teams: TeamLookup): TradePreset | null {
  if (trade.sides.length !== 2) return null
  const [a, b] = trade.sides
  const toPlayers = (side: typeof a) => side.received.map(p => ({ player_name: p.name, player_id: p.player_id }))
  return {
    teamA: { team_id: a.team_id, team_name: teamName(teams, a.team_id) },
    teamB: { team_id: b.team_id, team_name: teamName(teams, b.team_id) },
    playersA: toPlayers(b),
    playersB: toPlayers(a),
  }
}

function PendingTradeCard({ trade, teams, now }: { trade: PendingTrade; teams: TeamLookup; now: number }) {
  const { isMyTeam } = useMyTeam()
  const mine = trade.sides.some(s => isMyTeam(s.team_id))
  const left = trade.processes_at ? new Date(trade.processes_at).getTime() - now : null
  const other = trade.sides.find(s => s.team_id !== trade.proposed_by)
  const preset = tradePreset(trade, teams)

  return (
    <li className="la-event la-surface" data-mine={mine || undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center">
          <TransactionBadge kind="pending" />
          <span className="sr-only">: {trade.sides.map(s => teamName(teams, s.team_id)).join(' and ')}</span>
        </h2>
        <span className="la-meta">{left !== null ? `Processes ${formatCountdown(left)}` : 'Waiting for league review'}</span>
        {preset && (
          <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
            <Link
              to="/trade"
              state={{ tradePreset: preset }}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-blue-600 px-3 text-sm font-medium text-blue-700 hover:bg-blue-50 sm:min-h-9 sm:flex-none dark:border-blue-400 dark:text-blue-300 dark:hover:bg-blue-950/50"
            >
              Preview in Trade Analyzer
            </Link>
            <PendingTradeShareButton
              preset={preset}
              processes={left !== null ? `Processes ${when(trade.processes_at, now)}` : 'Waiting for league review'}
            />
          </div>
        )}
      </div>

      <div className="la-packages" data-paired={trade.sides.length > 1 || undefined}>
        {trade.sides.map((s, i) => (
          <TransactionPackage
            key={s.team_id}
            label={<>{teamName(teams, s.team_id)} would receive<MyTeamMark teamId={s.team_id} /></>}
            players={s.received}
            tone={i % 2 === 0 ? 'side-a' : 'side-b'}
          />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Step
          label="Proposed"
          value={when(trade.proposed_at, now)}
          note={trade.proposed_by != null ? `by ${teamAbbrev(teams, trade.proposed_by)}` : undefined}
          done
        />
        <Step label="Accepted" value={when(trade.accepted_at, now)} note={other ? `by ${teamAbbrev(teams, other.team_id)}` : undefined} done />
        <Step label="League review" value={`${trade.approvals} approve · ${trade.vetoes} veto`} done={trade.approvals + trade.vetoes > 0} />
        <Step label="Processes" value={when(trade.processes_at, now)} note={left !== null ? formatCountdown(left) : undefined} done={false} />
      </div>
    </li>
  )
}

const PendingTradesTab = ({ activity }: { activity: LeagueActivity }) => {
  const teams = useMemo(() => teamLookup(activity.teams), [activity.teams])
  const now = useNow()
  const pending = activity.pending_trades ?? []

  if (pending.length === 0) {
    return (
      <div className="rounded-lg bg-white p-6 text-center text-sm text-gray-500 shadow-md dark:bg-gray-800 dark:text-gray-400">
        No pending trades. Accepted trades show up here during the league&apos;s review period, then move to the Trades tab once they process.
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600 dark:text-gray-300">Accepted trades awaiting league review. Rosters update once they process.</p>
      <ul className="space-y-3">
        {pending.map(t => (
          <PendingTradeCard key={t.id} trade={t} teams={teams} now={now} />
        ))}
      </ul>
    </div>
  )
}

export default PendingTradesTab
