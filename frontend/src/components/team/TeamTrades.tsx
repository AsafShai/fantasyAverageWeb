import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import type { PendingTrade } from '../../types/activity'
import type { TradePreset } from '../../hooks/useTradeState'
import PlayerNameLink from '../PlayerNameLink'
import { formatCountdown, formatDay } from '../../utils/leagueActivity'
import { teamLookup, teamName, type TeamLookup } from '../activity/teams'
import { tradeForTeam, type TradePlayerRef } from './teamTradeList'
import { useTeamTrades } from './useTeamTrades'

function names(players: TradePlayerRef[], got = false) {
  if (players.length === 0) return <span className="mr-tm-trade-none">Nothing</span>
  return players.map((player, index) => (
    <span key={player.player_id}>
      {got ? (
        <span className="mr-tm-trade-got">
          <PlayerNameLink name={player.name} playerId={player.player_id} className="mr-tm-trade-player" />
        </span>
      ) : (
        <PlayerNameLink name={player.name} playerId={player.player_id} className="mr-tm-trade-player mr-tm-trade-sent" />
      )}
      {index < players.length - 1 && ', '}
    </span>
  ))
}

function partners(ids: number[], teams: TeamLookup) {
  return ids.map((id, index) => (
    <span key={id}>
      {index > 0 && ' & '}
      <Link to={`/team/${id}`} className="mr-tm-trade-team">{teamName(teams, id)}</Link>
    </span>
  ))
}

function analyzerPreset(trade: PendingTrade, teams: TeamLookup): TradePreset | null {
  if (trade.sides.length !== 2) return null
  const [a, b] = trade.sides
  const asPlayers = (side: typeof a) => side.received.map(player => ({ player_name: player.name, player_id: player.player_id }))
  return {
    teamA: { team_id: a.team_id, team_name: teamName(teams, a.team_id) },
    teamB: { team_id: b.team_id, team_name: teamName(teams, b.team_id) },
    playersA: asPlayers(b),
    playersB: asPlayers(a),
  }
}

function processLabel(iso: string | null): string | null {
  if (!iso) return null
  const when = new Date(iso)
  if (Number.isNaN(when.getTime())) return null
  const left = when.getTime() - Date.now()
  const clock = when.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  return left > 0 ? `Processes ${clock} · ${formatCountdown(left)}` : `Processes ${clock}`
}

/** Completed and pending trades for one fantasy team, in the team page's card style. */
export function TeamTrades({ teamId }: { teamId: number }) {
  const { data, isLoading, isError, pending, completed, hasTrades } = useTeamTrades(teamId)
  const [showPending, setShowPending] = useState(true)
  const teams = useMemo(() => teamLookup(data?.teams ?? []), [data?.teams])

  if (isLoading || isError || !hasTrades) return null

  return (
    <section className="mr-tm-panel mr-tm-trades" aria-label="Trades">
      <div className="mr-tm-panel-head">
        <div>
          <h2>Trades</h2>
          <p className="mr-meta">
            {`${pending.length > 0 ? `${pending.length} pending · ` : ''}${completed.length} completed`}
          </p>
        </div>
        <div className="mr-tm-trade-actions">
          {pending.length > 0 && (
            <div className="mr-tm-pending-switch">
              <span>Pending</span>
              <div className="mr-seg mr-sm mr-fit" role="group" aria-label="Pending trades">
                <button type="button" className="mr-seg-btn" aria-pressed={showPending} onClick={() => setShowPending(true)}>Show</button>
                <button type="button" className="mr-seg-btn" aria-pressed={!showPending} onClick={() => setShowPending(false)}>Hide</button>
              </div>
            </div>
          )}
          <Link to="/activity?tab=trades" className="mr-tm-trade-jump">League trades</Link>
        </div>
      </div>

      {isError && <p className="mr-meta">Trades could not be loaded.</p>}

      <div className="mr-tm-trade-scroll">
      {showPending && pending.length > 0 && (
        <ul className="mr-tm-pending-list">
          {pending.map(trade => {
            const view = tradeForTeam(trade.sides, teamId)
            if (!view) return null
            const preset = analyzerPreset(trade, teams)
            const when = processLabel(trade.processes_at)
            return (
              <li key={trade.id} className="mr-tm-pending">
                <div className="mr-tm-pending-top">
                  <span className="mr-tm-pending-pill">Pending</span>
                  {when && <span className="mr-meta">{when}</span>}
                </div>
                <p className="mr-tm-trade-with">with {partners(view.partnerIds, teams)}</p>
                <p className="mr-tm-flow"><b>Gets</b> {names(view.got, true)}</p>
                <p className="mr-tm-flow"><b>Sends</b> {names(view.sent)}</p>
                {preset && (
                  <Link to="/trade" state={{ tradePreset: preset }} className="mr-tm-trade-jump">
                    Preview in Trade Analyzer
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {completed.length === 0 && !isLoading && !isError && pending.length === 0 && (
        <p className="mr-meta">No trades yet this season.</p>
      )}

      {completed.length > 0 && (
        <ul className="mr-tm-trade-list">
          {completed.map(trade => {
            const view = tradeForTeam(trade.sides, teamId)
            if (!view) return null
            return (
              <li key={trade.id} className="mr-tm-trade">
                <div className="mr-tm-trade-when">
                  <time dateTime={trade.date}>{formatDay(trade.date)}</time>
                  <Link to={`/activity?tab=trades&trade=${trade.id}`} className="mr-tm-trade-jump">Details</Link>
                </div>
                <div className="mr-tm-trade-body">
                  <p className="mr-tm-trade-with">with {partners(view.partnerIds, teams)}</p>
                  <p className="mr-tm-flow"><b>Got</b> {names(view.got, true)}</p>
                  <p className="mr-tm-flow"><b>Sent</b> {names(view.sent)}</p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      </div>
    </section>
  )
}

export default TeamTrades
