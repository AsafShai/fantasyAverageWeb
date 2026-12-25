import { useState, useEffect, useId } from 'react'
import { countdownLabel } from '../tipTime'
import type { BoxTeamBox, FantasyNightContext, GameBoxScore } from '../../../types/boxScore'
import type { PregamePlayer } from '../pregameRoster'
import { TeamMark, FantasyTeamTag } from './playerMarks'
import { isMine } from './boxLine'
import { PlayerHeadshot } from '../../PlayerHeadshot'
import PlayerNameLink from '../../PlayerNameLink'
import InjuryBadge from '../../InjuryBadge'
import { badgeFromStatus } from '../../../utils/injuryBadges'
import { resolveFantasyContext } from '../fantasyLineupMark'
import { Checkbox } from '../../../ui'

/** Both rosters before tip-off. */

function TipCountdown({ startTime }: { startTime: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [startTime])
  const label = countdownLabel(startTime, now)
  if (!label) return null
  return (
    <p className="bxs-tip">
      {label !== 'Starting soon' && <span className="bxs-meta">Starts in</span>}
      <strong>{label}</strong>
    </p>
  )
}

function PregameSide({ team, players, mineIds, hideUnrostered, fantasyPlayers, active }: {
  team: BoxTeamBox
  players: PregamePlayer[]
  mineIds?: ReadonlySet<string>
  hideUnrostered: boolean
  fantasyPlayers?: Record<string, FantasyNightContext>
  active: boolean
}) {
  const accent = /^[0-9a-f]{6}$/i.test(team.color) ? `#${team.color}` : undefined
  const rostered = players.filter(player => player.rostered).length
  return (
    <div className="bxs-roster-card" data-active={active || undefined} style={{ borderBlockStartColor: accent }}>
      <div className="bxs-roster-team">
        <TeamMark team={team} />
        <div className="min-w-0">
          <h3>{team.name}</h3>
          <p className="bxs-meta">{rostered} rostered{!hideUnrostered && ` · ${players.length} players`}</p>
        </div>
      </div>
      {players.length === 0 ? (
        <p className="bxs-empty">{hideUnrostered ? 'No rostered players.' : 'No players.'}</p>
      ) : (
        <ul className="bxs-roster-list">
          {players.map(player => {
            const mine = isMine(mineIds, player.playerId)
            return (
              <li key={player.playerId ?? player.name} className="bxs-roster-row" data-mine={mine || undefined}>
                <PlayerHeadshot playerId={player.playerId} size={32} />
                <div className="bxs-player-copy">
                  <PlayerNameLink name={player.name} playerId={player.playerId} className="bxs-player-name" />
                  <div className="bxs-player-tags">
                    {player.position && <span className="bxs-meta">{player.position}</span>}
                    {player.injury && <InjuryBadge info={badgeFromStatus(player.name, player.injury, player.injurySource)} />}
                    {mine && <span className="bxs-mine">My team</span>}
                  </div>
                </div>
                <div className="bxs-pregame-owner">
                  <FantasyTeamTag
                    value={resolveFantasyContext(player.playerId, undefined, fantasyPlayers) ?? {
                      fantasy_team: player.fantasyTeam,
                      fantasy_team_name: player.fantasyTeamName,
                      lineup_slot: null,
                      started: null,
                    }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function PregameRosters({ game, players, loading, error, mineIds, fantasyPlayers }: {
  game: GameBoxScore
  players: { away: PregamePlayer[]; home: PregamePlayer[] } | null
  loading: boolean
  error: boolean
  mineIds?: ReadonlySet<string>
  fantasyPlayers?: Record<string, FantasyNightContext>
}) {
  const [hideUnrostered, setHideUnrostered] = useState(false)
  const [side, setSide] = useState<'away' | 'home'>('away')
  const headingId = useId()
  const visible = (side: PregamePlayer[]) => hideUnrostered ? side.filter(player => player.rostered) : side
  return (
    <section className="bxs-surface bxs-pregame" aria-labelledby={headingId}>
      <div className="bxs-pregame-head">
        <div>
          <h2 id={headingId}>Pregame rosters</h2>
          <p className="bxs-meta">NBA depth charts and fantasy ownership</p>
        </div>
        <TipCountdown startTime={game.start_time} />
      </div>
      <div className="bxs-pregame-controls">
        <label className="bxs-roster-filter">
          <Checkbox role="switch" checked={hideUnrostered} onChange={event => setHideUnrostered(event.target.checked)} />
          <span>Rostered players only</span>
          <span className="bxs-roster-filter-track" aria-hidden="true" />
        </label>
        {players && (
          <div className="bxs-segmented bxs-roster-chooser" role="group" aria-label="Pregame NBA team">
            {(['away', 'home'] as const).map(key => (
              <button key={key} type="button" aria-pressed={side === key} aria-label={game[key].name} onClick={() => setSide(key)}>
                <TeamMark team={game[key]} size="sm" />
                {game[key].abbreviation}
              </button>
            ))}
          </div>
        )}
      </div>
      {loading && <p className="bxs-empty" role="status">Loading rosters…</p>}
      {error && <p className="bxs-empty" data-error role="status">Could not load the rosters.</p>}
      {players && (
        <div className="bxs-roster-sides">
          {(['away', 'home'] as const).map(key => (
            <PregameSide key={key} team={game[key]} players={visible(players[key])} mineIds={mineIds} hideUnrostered={hideUnrostered} fantasyPlayers={fantasyPlayers} active={side === key} />
          ))}
        </div>
      )}
    </section>
  )
}
