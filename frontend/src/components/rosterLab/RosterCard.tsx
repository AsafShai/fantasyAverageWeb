import { useMemo, useState } from 'react'
import type { Team } from '../../types/api'
import { playerHeadshotUrl } from '../../utils/nbaImages'
import type { LeaguePlace, RosterSummary, ScoredPlayer } from './rosterMath'
import type { ResolvedRoster, RosterDef } from './rosterState'
import { ordinal, signed } from './format'

interface Props {
  letter: string
  color: string
  def: RosterDef
  resolved: ResolvedRoster
  summary: RosterSummary
  place: LeaguePlace | null
  teams: Team[]
  scored: ScoredPlayer[]
  size: number
  perPlayer: boolean
  canCopy: boolean
  canRemove: boolean
  onTeam: (teamId: number | null) => void
  onName: (name: string) => void
  onAdd: (player: ScoredPlayer) => void
  onDrop: (key: string) => void
  onReset: () => void
  onCopy: () => void
  onRemove: () => void
}

const SUGGESTIONS = 8

export function RosterCard({
  letter, color, def, resolved, summary, place, teams, scored, size, perPlayer,
  canCopy, canRemove, onTeam, onName, onAdd, onDrop, onReset, onCopy, onRemove,
}: Props) {
  const [search, setSearch] = useState('')
  const team = teams.find(t => t.team_id === def.teamId) ?? null
  const inRoster = useMemo(() => new Set(resolved.players.map(p => p.key)), [resolved.players])

  const autoName = team ? (resolved.edited ? `${team.team_name} · edited` : team.team_name) : 'Custom roster'

  const suggestions = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (term.length < 2) return []
    return scored
      .filter(s => !inRoster.has(s.key) && s.player.player_name.toLowerCase().includes(term))
      .slice(0, SUGGESTIONS)
  }, [search, scored, inRoster])

  // The team's own players left out: one click puts a man in.
  const bench = useMemo(
    () => (def.teamId == null ? [] : scored.filter(s => s.player.status === 'ONTEAM' && s.player.team_id === def.teamId && !inRoster.has(s.key))),
    [def.teamId, scored, inRoster],
  )

  const pick = (player: ScoredPlayer) => {
    onAdd(player)
    setSearch('')
  }

  return (
    <article className="rl-card" style={{ '--rl-color': color } as React.CSSProperties} aria-label={`Roster ${letter}`}>
      <header className="rl-card-head">
        <span className="rl-letter" aria-hidden="true">{letter}</span>
        <div className="rl-card-title">
          <input
            className="rl-name"
            aria-label={`Roster ${letter} name`}
            value={def.name ?? ''}
            placeholder={autoName}
            onChange={e => onName(e.target.value)}
          />
          <select
            className="rl-team"
            aria-label={`Roster ${letter} starts from`}
            value={def.teamId ?? ''}
            onChange={e => onTeam(e.target.value === '' ? null : Number(e.target.value))}
          >
            <option value="">Empty roster</option>
            {teams.map(t => <option key={t.team_id} value={t.team_id}>{t.team_name}</option>)}
          </select>
        </div>
        <div className="rl-score" title={perPlayer ? 'Average Z-score of the players' : 'Sum of the players\' Z-scores'}>
          <span className={`rl-score-num mr-num ${summary.totalZ >= 0 ? 'rl-up' : 'rl-down'}`}>{signed(summary.totalZ)}</span>
          <span className="rl-score-sub">
            {place ? `${ordinal(place.rank)} of ${place.of}` : 'Z-score'}
          </span>
        </div>
      </header>

      <p className="rl-count">
        {resolved.players.length} {resolved.players.length === 1 ? 'player' : 'players'}
        {!resolved.edited && team && ` · best ${size} by rank`}
      </p>

      {resolved.players.length === 0 && resolved.missing.length === 0 ? (
        <p className="rl-empty">Pick a team above, or search for players below.</p>
      ) : (
        <ul className="rl-players">
          {resolved.players.map(s => (
            <li key={s.key} className="rl-player">
              {s.player.player_id != null
                ? <img className="rl-face" src={playerHeadshotUrl(s.player.player_id)} alt="" loading="lazy" />
                : <span className="rl-face" />}
              <span className="rl-player-main">
                <span className="rl-player-name">{s.player.player_name}</span>
                <span className="rl-player-sub">{s.player.pro_team} · {s.player.positions.join('/')}</span>
              </span>
              <span className="rl-rank mr-num" title="Rank among all players in the period">#{s.rank}</span>
              <span className={`rl-z mr-num ${s.totalZ >= 0 ? 'rl-up' : 'rl-down'}`}>{signed(s.totalZ)}</span>
              <button type="button" className="rl-x" aria-label={`Remove ${s.player.player_name}`} onClick={() => onDrop(s.key)}>×</button>
            </li>
          ))}
          {resolved.missing.map(m => (
            <li key={m.key} className="rl-player rl-player-off">
              <span className="rl-face" />
              <span className="rl-player-main">
                <span className="rl-player-name">{m.name}</span>
                <span className="rl-player-sub">No games in this period</span>
              </span>
              <button type="button" className="rl-x" aria-label={`Remove ${m.name}`} onClick={() => onDrop(m.key)}>×</button>
            </li>
          ))}
        </ul>
      )}

      <div className="rl-add">
        <input
          className="rl-search"
          type="search"
          aria-label={`Add a player to roster ${letter}`}
          placeholder="Add any player…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        {suggestions.length > 0 && (
          <ul className="rl-suggest" role="listbox">
            {suggestions.map(s => (
              <li key={s.key}>
                <button type="button" role="option" aria-selected="false" onClick={() => pick(s)}>
                  <span className="rl-player-name">{s.player.player_name}</span>
                  <span className="rl-player-sub">
                    {s.player.status === 'ONTEAM' ? (s.player.fantasy_team_name ?? 'Rostered') : 'Free agent'} · #{s.rank}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {bench.length > 0 && (
        <div className="rl-bench">
          <span className="rl-bench-label">Rest of {team?.team_name ?? 'the team'}</span>
          <div className="rl-bench-chips">
            {bench.map(s => (
              <button key={s.key} type="button" className="rl-chip" onClick={() => onAdd(s)} title={`Add ${s.player.player_name}`}>
                + {s.player.player_name} <span className="rl-chip-rank mr-num">#{s.rank}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <footer className="rl-card-foot">
        {canCopy && <button type="button" className="rl-link" onClick={onCopy}>Copy to try a change</button>}
        {resolved.edited && team && <button type="button" className="rl-link" onClick={onReset}>Back to best {size}</button>}
        {canRemove && <button type="button" className="rl-link rl-link-danger" onClick={onRemove}>Remove</button>}
      </footer>
    </article>
  )
}
