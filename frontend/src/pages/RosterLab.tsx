import { useEffect, useMemo } from 'react'
import { useGetAllPlayersQuery, useGetTeamsListQuery } from '../store/api/fantasyApi'
import type { TimePeriod } from '../types/api'
import { useMyTeam } from '../context/MyTeamContext'
import { usePersistedState } from '../hooks/usePersistedState'
import { DEFAULT_CATEGORIES, type RankingCategory } from '../utils/playerRankings'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import {
  DEFAULT_ROSTER_SIZE,
  leagueBaselines,
  leaguePlace,
  scorePlayers,
  summarizeRoster,
  type LeaguePlace,
  type RosterMode,
} from '../components/rosterLab/rosterMath'
import {
  MAX_ROSTERS,
  ROSTER_LETTERS,
  copyOfRoster,
  newRosterId,
  resolveRoster,
  withPlayer,
  withoutPlayer,
  type RosterDef,
} from '../components/rosterLab/rosterState'
import { RosterCard } from '../components/rosterLab/RosterCard'
import { RosterCompare, type CompareColumn } from '../components/rosterLab/RosterCompare'
import '../mobile/pages/playerRankings/playerRankings.css'
import '../components/rosterLab/rosterLab.css'

type Period = Exclude<TimePeriod, 'custom' | 'last_night'>

const PERIODS: { id: Period; label: string; emoji: string }[] = [
  { id: 'season', label: 'Full Season', emoji: '📅' },
  { id: 'last_30', label: 'Last 30 Days', emoji: '📈' },
  { id: 'last_15', label: 'Last 15 Days', emoji: '📊' },
  { id: 'last_7', label: 'Last 7 Days', emoji: '🔥' },
]

const MODES: { id: RosterMode; label: string }[] = [
  { id: 'total', label: 'Whole roster' },
  { id: 'per_player', label: 'Per player' },
]

// Identity colours of the rosters, in a fixed order.
const ROSTER_COLORS = ['#2563EB', '#7C3AED', '#0D9488', '#D97706']

const MIN_SIZE = 5
const MAX_SIZE = 15

export default function RosterLab() {
  const [period, setPeriod] = usePersistedState<Period>('rosterLab.period', 'season')
  const [size, setSize] = usePersistedState<number>('rosterLab.size', DEFAULT_ROSTER_SIZE)
  const [mode, setMode] = usePersistedState<RosterMode>('rosterLab.mode', 'total')
  const [rosters, setRosters] = usePersistedState<RosterDef[]>('rosterLab.rosters', [])

  const { data: teams = [], isLoading: teamsLoading } = useGetTeamsListQuery()
  const { data, isLoading, isFetching, error } = useGetAllPlayersQuery({ page: 1, limit: 1200, time_period: period })
  const { myTeamId } = useMyTeam()

  // First visit: my team's best players, ready to look at.
  useEffect(() => {
    if (rosters.length === 0 && !teamsLoading) {
      setRosters([{ id: newRosterId(), teamId: myTeamId, members: null }])
    }
  }, [rosters.length, teamsLoading, myTeamId, setRosters])

  const categories: RankingCategory[] = data?.categories?.length ? data.categories : DEFAULT_CATEGORIES
  const reverseCategories = useMemo(() => new Set(data?.reverse_categories ?? []), [data])
  const scored = useMemo(
    () => scorePlayers(data?.players ?? [], categories, reverseCategories),
    [data, categories, reverseCategories],
  )
  const baselines = useMemo(
    () => leagueBaselines(scored, teams.map(t => t.team_id), size, categories, mode),
    [scored, teams, size, categories, mode],
  )

  const view = useMemo(() => rosters.map((def, i) => {
    const resolved = resolveRoster(def, scored, size)
    const summary = summarizeRoster(resolved.players, categories, mode)
    const placeOf = (cat: RankingCategory | 'total') => leaguePlace(summary, baselines, cat, def.teamId, reverseCategories)
    const places = Object.fromEntries(
      [...categories, 'total'].map(cat => [cat, placeOf(cat)]),
    ) as Record<RankingCategory | 'total', LeaguePlace>
    const team = teams.find(t => t.team_id === def.teamId)
    const name = def.name?.trim() || (team ? (resolved.edited ? `${team.team_name} · edited` : team.team_name) : 'Custom roster')
    return { def, resolved, summary, places, name, letter: ROSTER_LETTERS[i], color: ROSTER_COLORS[i] }
  }), [rosters, scored, size, categories, mode, baselines, reverseCategories, teams])

  const update = (id: string, change: (def: RosterDef) => RosterDef) =>
    setRosters(list => list.map(def => (def.id === id ? change(def) : def)))

  const canAdd = rosters.length < MAX_ROSTERS
  const columns: CompareColumn[] = view
    .filter(v => v.resolved.players.length > 0)
    .map(({ letter, color, name, summary, places }) => ({ letter, color, name, summary, places }))

  return (
    <div className="rl-page mr-root">
      <header className="rl-head">
        <h1 className="rl-title">🧪 Roster Lab</h1>
        <p className="rl-sub">
          See where a roster is strong and weak in every category, then put it next to another one:
          before and after a trade, two offers, or you against a rival.
        </p>
      </header>

      <section className="pr-filters rl-filters" aria-label="Roster Lab settings">
        <div className="pr-block">
          <span className="pr-label">Period</span>
          <div className="pr-period" role="group" aria-label="Period">
            {PERIODS.map(p => (
              <button key={p.id} type="button" className={`pr-period-btn${period === p.id ? ' pr-period-on' : ''}`}
                aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>
                <span aria-hidden="true">{p.emoji}</span>
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="pr-block">
          <span className="pr-label">Roster size</span>
          <div className="rl-stepper" role="group" aria-label="Roster size">
            <button type="button" aria-label="One player fewer" disabled={size <= MIN_SIZE} onClick={() => setSize(n => Math.max(MIN_SIZE, n - 1))}>−</button>
            <span className="mr-num" aria-live="polite">Best {size}</span>
            <button type="button" aria-label="One player more" disabled={size >= MAX_SIZE} onClick={() => setSize(n => Math.min(MAX_SIZE, n + 1))}>+</button>
          </div>
        </div>
        <div className="pr-block">
          <span className="pr-label">Numbers</span>
          <div className="pr-period" role="group" aria-label="Numbers">
            {MODES.map(m => (
              <button key={m.id} type="button" className={`pr-period-btn${mode === m.id ? ' pr-period-on' : ''}`}
                aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {isLoading && <LoadingSpinner />}
      {error != null && <ErrorMessage message="Could not load the players." />}

      {data && (
        <div className={isFetching ? 'rl-body rl-body-busy' : 'rl-body'}>
          <div className="rl-cards" data-count={view.length + (canAdd ? 1 : 0)}>
            {view.map(v => (
              <RosterCard
                key={v.def.id}
                letter={v.letter}
                color={v.color}
                def={v.def}
                resolved={v.resolved}
                summary={v.summary}
                place={v.resolved.players.length > 0 ? v.places.total : null}
                teams={teams}
                scored={scored}
                size={size}
                perPlayer={mode === 'per_player'}
                canCopy={canAdd && v.resolved.players.length > 0}
                canRemove={rosters.length > 1}
                onTeam={teamId => update(v.def.id, def => ({ ...def, teamId, members: null }))}
                onName={name => update(v.def.id, def => ({ ...def, name }))}
                onAdd={player => update(v.def.id, def => withPlayer(def, v.resolved, player))}
                onDrop={key => update(v.def.id, def => withoutPlayer(def, v.resolved, key))}
                onReset={() => update(v.def.id, def => ({ ...def, members: null }))}
                onCopy={() => setRosters(list => [...list, copyOfRoster(v.def, v.resolved, `${v.name} · after`)])}
                onRemove={() => setRosters(list => list.filter(def => def.id !== v.def.id))}
              />
            ))}
            {canAdd && (
              <div className="rl-card rl-new">
                <span className="rl-new-title">Compare with…</span>
                <select
                  className="rl-team rl-new-select"
                  aria-label="Add a team's roster"
                  value=""
                  onChange={e => {
                    const teamId = Number(e.target.value)
                    if (teamId) setRosters(list => [...list, { id: newRosterId(), teamId, members: null }])
                  }}
                >
                  <option value="">Another team</option>
                  {teams.map(t => <option key={t.team_id} value={t.team_id}>{t.team_name}</option>)}
                </select>
                <button type="button" className="rl-new-btn"
                  onClick={() => setRosters(list => [...list, { id: newRosterId(), teamId: null, members: [] }])}>
                  An empty roster
                </button>
                <p className="rl-new-hint">
                  To test a trade, use “Copy to try a change” on your roster, then swap the players in the copy.
                </p>
              </div>
            )}
          </div>

          {columns.length > 0 && (
            <RosterCompare
              columns={columns}
              categories={categories}
              reverseCategories={reverseCategories}
              baselines={baselines}
              perPlayer={mode === 'per_player'}
            />
          )}
        </div>
      )}
    </div>
  )
}
