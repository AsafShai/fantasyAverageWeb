import { useEffect, useMemo, useRef, useState } from 'react'
import type { Team } from '../../types/api'
import { CATEGORY_LABELS, type RankingCategory } from '../../utils/playerRankings'
import { fantasyTeamOptionLabel, leadWithMyTeam } from '../../myTeam/display'
import { PlayerHeadshot } from '../PlayerHeadshot'
import PlayerNameLink from '../PlayerNameLink'
import {
  biggestMoves,
  rosterImpact,
  summarizeRoster,
  type CategoryMove,
  type LeaguePlace,
  type RosterMode,
  type RosterSummary,
  type ScoredPlayer,
} from './rosterMath'
import type { ResolvedRoster, RosterDef } from './rosterState'
import type { BoardKey } from './RosterBoard'
import { categoryDelta, ordinal, signed } from './format'

export interface RosterPreviewChange {
  add?: ScoredPlayer
  dropKey?: string
}

interface Props {
  letter: string
  color: string
  def: RosterDef
  resolved: ResolvedRoster
  summary: RosterSummary
  /** The team's best players the roster started from; null for a roster with no team. */
  baseline: ScoredPlayer[] | null
  /** Overall Z before the changes; null when nothing changed or there is no "before". */
  zBefore: number | null
  place: LeaguePlace | null
  teams: Team[]
  myTeamId: number | null
  scored: ScoredPlayer[]
  categories: RankingCategory[]
  reverseCategories: Set<RankingCategory>
  spread: Record<RankingCategory, number>
  mode: RosterMode
  size: number
  /** The category the finder lists free agents by; null when the finder is closed. */
  findBy: BoardKey | null
  /** Another roster a player can be sent to with one click (two rosters on the page). */
  sendTo: { letter: string; has: (key: string) => boolean } | null
  canCopy: boolean
  canRemove: boolean
  onTeam: (teamId: number | null) => void
  onName: (name: string) => void
  /** `replaceKey`: the player he takes the place of, for a straight swap. */
  onAdd: (player: ScoredPlayer, replaceKey?: string | null) => void
  onDrop: (key: string) => void
  onSend: (player: ScoredPlayer) => void
  onReset: () => void
  onCopy: () => void
  onRemove: () => void
  onFindBy: (cat: BoardKey | null) => void
  onPreview: (change: RosterPreviewChange | null) => void
}

const SUGGESTIONS = 8

const isFree = (s: ScoredPlayer) => s.player.status !== 'ONTEAM'

function MoveChip({ move, reverse }: { move: CategoryMove; reverse: boolean }) {
  const text = categoryDelta(move.cat, move.delta)
  if (!text) return null
  const better = reverse ? move.delta < 0 : move.delta > 0
  return (
    <span className={`rl-move mr-num ${better ? 'rl-move-up' : 'rl-move-down'}`}>
      {CATEGORY_LABELS[move.cat] ?? move.cat} {text}
    </span>
  )
}

export function RosterCard({
  letter, color, def, resolved, summary, baseline, zBefore, place, teams, myTeamId, scored, categories, reverseCategories,
  spread, mode, size, findBy, sendTo, canCopy, canRemove,
  onTeam, onName, onAdd, onDrop, onSend, onReset, onCopy, onRemove, onFindBy, onPreview,
}: Props) {
  const [search, setSearch] = useState('')
  const [focused, setFocused] = useState(false)
  // The player a new man would replace; null adds without dropping anybody.
  const [swapKey, setSwapKey] = useState<string | null>(null)
  const rootRef = useRef<HTMLElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const team = teams.find(t => t.team_id === def.teamId) ?? null
  const inRoster = useMemo(() => new Set(resolved.players.map(p => p.key)), [resolved.players])
  const baseKeys = useMemo(() => new Set((baseline ?? []).map(p => p.key)), [baseline])
  const changed = resolved.edited && baseline != null
  const swapOut = swapKey == null ? null : (resolved.players.find(p => p.key === swapKey) ?? null)

  const autoName = team ? (resolved.edited ? `${team.team_name} · edited` : team.team_name) : 'Custom roster'
  const term = search.trim().toLowerCase()
  const searching = term.length >= 2
  const finderOpen = findBy != null || searching || focused

  // The finder was opened from the scoreboard: bring this card's list into view.
  useEffect(() => {
    if (findBy != null) rootRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }, [findBy])

  // A typed name looks through every player; an empty box lists the best free agents for the chosen category.
  const suggestions = useMemo(() => {
    if (!finderOpen) return []
    const pool = scored.filter(s => !inRoster.has(s.key))
    if (searching) return pool.filter(s => s.player.player_name.toLowerCase().includes(term)).slice(0, SUGGESTIONS)
    const by = findBy ?? 'total'
    const worth = (s: ScoredPlayer) => (by === 'total' ? s.totalZ : (s.zScores[by] ?? 0))
    return pool.filter(isFree).sort((a, b) => worth(b) - worth(a)).slice(0, SUGGESTIONS)
  }, [finderOpen, searching, term, scored, inRoster, findBy])

  const impactOf = (players: ScoredPlayer[]) =>
    rosterImpact(summary, summarizeRoster(players, categories, mode), categories, spread, reverseCategories)

  // The team's own players left out: one click puts a man in.
  const bench = useMemo(
    () => (def.teamId == null ? [] : scored.filter(s => s.player.status === 'ONTEAM' && s.player.team_id === def.teamId && !inRoster.has(s.key))),
    [def.teamId, scored, inRoster],
  )

  const pick = (player: ScoredPlayer) => {
    onAdd(player, swapOut?.key ?? null)
    onPreview(null)
    setSearch('')
    setSwapKey(null)
  }
  const tryAdd = (player: ScoredPlayer) => onPreview({ add: player, dropKey: swapOut?.key })
  const startSwap = (key: string) => {
    setSwapKey(key)
    setFocused(true)
    rootRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }
  const closeFinder = () => {
    setSearch('')
    setFocused(false)
    setSwapKey(null)
    onFindBy(null)
    onPreview(null)
    inputRef.current?.blur()
  }

  const zMove = zBefore == null ? 0 : summary.totalZ - zBefore

  return (
    <article ref={rootRef} className="rl-card" style={{ '--rl-color': color } as React.CSSProperties} aria-label={`Roster ${letter}`}>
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
            {leadWithMyTeam(teams, myTeamId).map(t => (
              <option key={t.team_id} value={t.team_id}>{fantasyTeamOptionLabel(t.team_name, t.team_id === myTeamId)}</option>
            ))}
          </select>
        </div>
        <div className="rl-score" title={mode === 'per_player' ? 'Average Z-score of the players' : 'Sum of the players\' Z-scores'}>
          <span className={`rl-score-num mr-num ${summary.totalZ >= 0 ? 'rl-up' : 'rl-down'}`}>{signed(summary.totalZ)}</span>
          <span className="rl-score-sub">
            {Math.abs(zMove) >= 0.005 && (
              <span className={`mr-num ${zMove > 0 ? 'rl-up' : 'rl-down'}`}>{zMove > 0 ? '▲' : '▼'}{Math.abs(zMove).toFixed(2)} · </span>
            )}
            {place ? `${ordinal(place.rank)} of ${place.of}` : 'Z-score'}
          </span>
        </div>
      </header>

      <div className={`rl-add${finderOpen ? ' rl-add-open' : ''}`}>
        <div className="rl-search-row">
          <input
            ref={inputRef}
            className="rl-search"
            type="search"
            aria-label={`Add a player to roster ${letter}`}
            placeholder="Add a player: a name, or browse free agents"
            value={search}
            onChange={e => setSearch(e.target.value)}
            onFocus={() => setFocused(true)}
            onKeyDown={e => { if (e.key === 'Escape') closeFinder() }}
          />
          {finderOpen && <button type="button" className="rl-link" onClick={closeFinder}>Done</button>}
        </div>
        {finderOpen && (
          <>
            {!searching && (
              <div className="rl-find-cats" role="group" aria-label="Best free agents by">
                <span className="rl-find-label">Best free agents in</span>
                {(['total', ...categories] as BoardKey[]).map(cat => {
                  const on = (findBy ?? 'total') === cat
                  return (
                    <button key={cat} type="button" className={`rl-find-cat${on ? ' rl-find-cat-on' : ''}`} aria-pressed={on} onClick={() => onFindBy(cat)}>
                      {cat === 'total' ? 'Overall' : (CATEGORY_LABELS[cat] ?? cat)}
                    </button>
                  )
                })}
              </div>
            )}
            <label className="rl-swap">
              <span className="rl-find-label">In place of</span>
              <select aria-label="The player he replaces" value={swapOut?.key ?? ''} onChange={e => setSwapKey(e.target.value || null)}>
                <option value="">Nobody: just add him</option>
                {resolved.players.map(p => <option key={p.key} value={p.key}>{p.player.player_name}</option>)}
              </select>
            </label>
            {suggestions.length === 0 ? (
              <p className="rl-empty">{searching ? 'No player by that name has played in this period.' : 'No free agents with a game in this period.'}</p>
            ) : (
              <ul className="rl-suggest" role="listbox" aria-label="Players to add" onMouseLeave={() => onPreview(null)}>
                {suggestions.map(s => {
                  const impact = impactOf([...resolved.players.filter(p => p !== swapOut), s])
                  const moves = biggestMoves(impact, 3)
                  // The category asked for comes first, whatever its size.
                  const asked = findBy != null && findBy !== 'total' ? impact.moves.find(m => m.cat === findBy) : undefined
                  const chips = asked ? [asked, ...moves.filter(m => m.cat !== asked.cat).slice(0, 2)] : moves
                  return (
                    <li key={s.key}>
                      <button
                        type="button"
                        role="option"
                        aria-selected="false"
                        onClick={() => pick(s)}
                        onMouseEnter={() => tryAdd(s)}
                        onFocus={() => tryAdd(s)}
                        onBlur={() => onPreview(null)}
                      >
                        <PlayerHeadshot playerId={s.player.player_id} size={30} />
                        <span className="rl-player-main">
                          <span className="rl-player-name">{s.player.player_name}</span>
                          <span className="rl-player-sub">
                            {isFree(s) ? 'Free agent' : (s.player.fantasy_team_name ?? 'Rostered')} · {s.player.pro_team} · #{s.rank}
                          </span>
                          <span className="rl-moves">
                            <span className={`rl-move mr-num ${impact.totalZ >= 0 ? 'rl-move-up' : 'rl-move-down'}`}>Z {signed(impact.totalZ)}</span>
                            {chips.map(m => <MoveChip key={m.cat} move={m} reverse={reverseCategories.has(m.cat)} />)}
                          </span>
                        </span>
                        <span className="rl-plus" aria-hidden="true">+</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}
      </div>

      <p className="rl-count">
        {resolved.players.length} {resolved.players.length === 1 ? 'player' : 'players'}
        {!resolved.edited && team && ` · best ${size} by rank`}
        {changed && resolved.players.length !== baseline.length && (
          <span className="rl-count-warn"> · was {baseline.length}: {resolved.players.length > baseline.length ? 'drop' : 'add'} {Math.abs(resolved.players.length - baseline.length)} to compare like for like</span>
        )}
      </p>

      {resolved.players.length === 0 && resolved.missing.length === 0 ? (
        <p className="rl-empty">Pick a team above, or add players.</p>
      ) : (
        <ul className="rl-players" onMouseLeave={() => onPreview(null)}>
          {resolved.players.map(s => (
            <li key={s.key} className="rl-player">
              <PlayerHeadshot playerId={s.player.player_id} size={28} />
              <span className="rl-player-main">
                <span className="rl-player-name">
                  <PlayerNameLink name={s.player.player_name} playerId={s.player.player_id} className="rl-player-link" />
                  {changed && !baseKeys.has(s.key) && <span className="rl-tag rl-tag-in">In</span>}
                </span>
                <span className="rl-player-sub">{s.player.pro_team} · {s.player.positions.join('/')}</span>
              </span>
              <span className="rl-rank mr-num" title="Rank among all players in the period">#{s.rank}</span>
              <span className={`rl-z mr-num ${s.totalZ >= 0 ? 'rl-up' : 'rl-down'}`}>{signed(s.totalZ)}</span>
              {sendTo && !sendTo.has(s.key) && (
                <button type="button" className="rl-x rl-send" title={`Send ${s.player.player_name} to roster ${sendTo.letter}`}
                  aria-label={`Send ${s.player.player_name} to roster ${sendTo.letter}`} onClick={() => onSend(s)}>
                  →{sendTo.letter}
                </button>
              )}
              <button type="button" className={`rl-x rl-swap-btn${swapOut === s ? ' rl-swap-on' : ''}`} title={`Replace ${s.player.player_name}: see who could take his place`}
                aria-label={`Replace ${s.player.player_name}`} aria-pressed={swapOut === s} onClick={() => (swapOut === s ? setSwapKey(null) : startSwap(s.key))}>
                ⇄
              </button>
              <button
                type="button"
                className="rl-x"
                aria-label={`Remove ${s.player.player_name}`}
                onClick={() => { onPreview(null); onDrop(s.key) }}
                onMouseEnter={() => onPreview({ dropKey: s.key })}
                onFocus={() => onPreview({ dropKey: s.key })}
                onBlur={() => onPreview(null)}
              >×</button>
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

      {bench.length > 0 && (
        <div className="rl-bench">
          <span className="rl-bench-label">Rest of {team?.team_name ?? 'the team'} · not counted</span>
          <ul className="rl-players rl-bench-list" onMouseLeave={() => onPreview(null)}>
            {bench.map(s => (
              <li key={s.key} className="rl-player rl-player-bench">
                <PlayerHeadshot playerId={s.player.player_id} size={24} />
                <span className="rl-player-main">
                  <span className="rl-player-name">
                    {s.player.player_name}
                    {changed && baseKeys.has(s.key) && <span className="rl-tag rl-tag-out">Out</span>}
                  </span>
                </span>
                <span className="rl-rank mr-num">#{s.rank}</span>
                <span className={`rl-z mr-num ${s.totalZ >= 0 ? 'rl-up' : 'rl-down'}`}>{signed(s.totalZ)}</span>
                <button
                  type="button"
                  className="rl-x rl-x-add"
                  aria-label={`Add ${s.player.player_name}`}
                  onClick={() => { onPreview(null); onAdd(s) }}
                  onMouseEnter={() => onPreview({ add: s })}
                  onFocus={() => onPreview({ add: s })}
                  onBlur={() => onPreview(null)}
                >+</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <footer className="rl-card-foot">
        {canCopy && <button type="button" className="rl-link" title="A second copy of this roster, to try another change next to it" onClick={onCopy}>Duplicate</button>}
        {resolved.edited && team && <button type="button" className="rl-link" onClick={onReset}>Back to best {size}</button>}
        {canRemove && <button type="button" className="rl-link rl-link-danger" onClick={onRemove}>Remove</button>}
      </footer>
    </article>
  )
}
