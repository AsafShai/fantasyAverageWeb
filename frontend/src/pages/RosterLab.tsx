import { useEffect, useMemo, useState } from 'react'
import { useGetAllPlayersQuery, useGetTeamsListQuery } from '../store/api/fantasyApi'
import type { TimePeriod } from '../types/api'
import { useMyTeam } from '../context/MyTeamContext'
import { usePersistedState } from '../hooks/usePersistedState'
import { DEFAULT_CATEGORIES, effectiveRankingWeights, type RankingCategory } from '../utils/playerRankings'
import { orderCategories } from '../utils/statOrder'
import { fantasyTeamOptionLabel, leadWithMyTeam } from '../myTeam/display'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import { CategoryWeightsPanel } from '../components/playerRankings/CategoryWeightsPanel'
import {
  DEFAULT_ROSTER_SIZE,
  leagueBaselines,
  leaguePlace,
  leagueSpread,
  scorePlayers,
  summarizeRoster,
  type LeaguePlace,
  type RosterMode,
  type RosterSummary,
  type ScoredPlayer,
} from '../components/rosterLab/rosterMath'
import {
  MAX_ROSTERS,
  ROSTER_LETTERS,
  addPlayerAcross,
  baselinePlayers,
  copyOfRoster,
  movePlayer,
  newRosterId,
  presetRosters,
  resolveRoster,
  withoutPlayer,
  type RosterDef,
  type RosterPreset,
} from '../components/rosterLab/rosterState'
import { RosterCard, type RosterPreviewChange } from '../components/rosterLab/RosterCard'
import { RosterBoard, type BoardKey, type BoardLine, type BoardRow } from '../components/rosterLab/RosterBoard'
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
const UNDO_STEPS = 30
const EVEN_WEIGHTS: Record<RankingCategory, number> = {}

export default function RosterLab() {
  const [period, setPeriod] = usePersistedState<Period>('rosterLab.period', 'season')
  const [size, setSize] = usePersistedState<number>('rosterLab.size', DEFAULT_ROSTER_SIZE)
  const [mode, setMode] = usePersistedState<RosterMode>('rosterLab.mode', 'total')
  const [rosters, setRosters] = usePersistedState<RosterDef[]>('rosterLab.rosters', [])
  // The same record Player Rankings, Trade and Fantasy Night keep.
  const [savedWeights, setSavedWeights] = usePersistedState<Record<RankingCategory, number>>('playerRankings.weights', EVEN_WEIGHTS)
  const [past, setPast] = useState<RosterDef[][]>([])
  const [finder, setFinder] = useState<{ id: string; cat: BoardKey } | null>(null)
  const [preview, setPreview] = useState<({ id: string } & RosterPreviewChange) | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const { data: teams = [], isLoading: teamsLoading } = useGetTeamsListQuery()
  const { data, isLoading, isFetching, error } = useGetAllPlayersQuery({ page: 1, limit: 1200, time_period: period })
  const { myTeamId } = useMyTeam()

  // First visit: my team's best players, ready to look at.
  useEffect(() => {
    if (rosters.length === 0 && !teamsLoading) {
      setRosters([{ id: newRosterId(), teamId: myTeamId, members: null }])
    }
  }, [rosters.length, teamsLoading, myTeamId, setRosters])

  const categories: RankingCategory[] = useMemo(
    () => orderCategories(data?.categories?.length ? data.categories : DEFAULT_CATEGORIES),
    [data],
  )
  const reverseCategories = useMemo(() => new Set(data?.reverse_categories ?? []), [data])
  const weights = useMemo(() => effectiveRankingWeights(categories, savedWeights), [categories, savedWeights])
  const counted = useMemo(() => new Set(categories.filter(cat => (weights[cat] ?? 1) > 0)), [categories, weights])
  const scored = useMemo(
    () => scorePlayers(data?.players ?? [], categories, reverseCategories, weights),
    [data, categories, reverseCategories, weights],
  )
  const baselines = useMemo(
    () => leagueBaselines(scored, teams.map(t => t.team_id), size, categories, mode),
    [scored, teams, size, categories, mode],
  )
  const spread = useMemo(() => leagueSpread(baselines, categories), [baselines, categories])

  const view = useMemo(() => {
    const lineOf = (players: ScoredPlayer[], teamId: number | null): BoardLine => {
      const summary: RosterSummary = summarizeRoster(players, categories, mode)
      const places = Object.fromEntries(
        [...categories, 'total'].map(cat => [cat, leaguePlace(summary, baselines, cat, teamId, reverseCategories)]),
      ) as Record<BoardKey, LeaguePlace>
      return { summary, places }
    }
    return rosters.map((def, i) => {
      const resolved = resolveRoster(def, scored, size)
      const now = lineOf(resolved.players, def.teamId)
      const baseline = baselinePlayers(def, scored, size)
      const before = resolved.edited && baseline ? lineOf(baseline, def.teamId) : null
      const team = teams.find(t => t.team_id === def.teamId)
      const name = def.name?.trim() || (team ? (resolved.edited ? `${team.team_name} · edited` : team.team_name) : 'Custom roster')
      return { def, resolved, now, before, baseline, lineOf, name, letter: ROSTER_LETTERS[i], color: ROSTER_COLORS[i] }
    })
  }, [rosters, scored, size, categories, mode, baselines, reverseCategories, teams])

  const resolvedOf = (id: string) => view.find(v => v.def.id === id)!.resolved

  /** A change to the rosters that Undo can take back. */
  const commit = (change: (list: RosterDef[]) => RosterDef[]) => {
    setPast(steps => [...steps.slice(-(UNDO_STEPS - 1)), rosters])
    setRosters(change(rosters))
    setPreview(null)
  }
  const update = (id: string, change: (def: RosterDef) => RosterDef) =>
    commit(list => list.map(def => (def.id === id ? change(def) : def)))
  const undo = () => {
    const last = past[past.length - 1]
    if (!last) return
    setPast(steps => steps.slice(0, -1))
    setRosters(last)
    setPreview(null)
  }

  // The team the ready-made analyses start from: mine, or the first roster's.
  const homeTeamId = myTeamId ?? rosters.find(def => def.teamId != null)?.teamId ?? null
  const start = (preset: RosterPreset, rivalId: number | null = null) => {
    commit(() => presetRosters(preset, homeTeamId, rivalId))
    setFinder(null)
  }

  const canAdd = rosters.length < MAX_ROSTERS
  const shown = view.filter(v => v.resolved.players.length > 0)
  const columns: CompareColumn[] = shown.map(({ letter, color, name, now }) => ({ letter, color, name, ...now }))
  const boardRows: BoardRow[] = shown.map(v => {
    let tried: BoardRow['preview'] = null
    if (preview?.id === v.def.id) {
      const { add, dropKey } = preview
      const dropped = dropKey ? v.resolved.players.find(p => p.key === dropKey) : undefined
      const players = [...v.resolved.players.filter(p => p !== dropped), ...(add ? [add] : [])]
      const label = add && dropped
        ? `${add.player.player_name} for ${dropped.player.player_name}`
        : add ? `with ${add.player.player_name}` : dropped ? `without ${dropped.player.player_name}` : null
      if (label) tried = { ...v.lineOf(players, v.def.teamId), label }
    }
    return { id: v.def.id, letter: v.letter, color: v.color, name: v.name, now: v.now, before: v.before, preview: tried }
  })
  const orderedTeams = leadWithMyTeam(teams, myTeamId)
  const weighted = categories.some(cat => (weights[cat] ?? 1) !== 1)
  const settingsSummary = [
    PERIODS.find(p => p.id === period)?.label,
    `Best ${size}`,
    MODES.find(m => m.id === mode)?.label,
    ...(weighted ? ['Weighted'] : []),
  ].join(' · ')

  return (
    <div className="rl-page mr-root">
      <header className="rl-head">
        <h1 className="rl-title">🧪 Roster Lab</h1>
        <div className="rl-head-tools">
          <button type="button" className={`rl-start-btn rl-start-quiet rl-settings-btn${settingsOpen ? ' rl-settings-on' : ''}`}
            aria-expanded={settingsOpen} onClick={() => setSettingsOpen(open => !open)}
            title="Period, roster size, whole roster or per player, and category weights">
            <span aria-hidden="true">⚙️</span>
            <span className="rl-settings-text">{settingsSummary}</span>
            <span aria-hidden="true">{settingsOpen ? '▴' : '▾'}</span>
          </button>
          <button type="button" className="rl-start-btn rl-start-quiet" disabled={past.length === 0} onClick={undo} title="Take back the last change">
            <span aria-hidden="true">↩</span> Undo
          </button>
        </div>
      </header>

      <div className="rl-setup">
      <section className="rl-start" aria-label="Start an analysis">
        <div className="rl-start-row">
          <span className="pr-label">Start with</span>
          <button type="button" className="rl-start-btn" disabled={homeTeamId == null} onClick={() => start('solo')}
            title="Your roster alone. Add, drop or swap players: every category shows before and after.">
            <span aria-hidden="true">🔁</span> Add / drop / trade
          </button>
          <label className="rl-start-btn rl-start-pick" title="Your roster next to a rival's. Send players across to try a trade.">
            <span aria-hidden="true">⚔️</span> Me vs
            <select
              aria-label="Me against a rival"
              value=""
              disabled={homeTeamId == null}
              onChange={e => { if (e.target.value) start('versus', Number(e.target.value)) }}
            >
              <option value="">a rival…</option>
              {teams.filter(t => t.team_id !== homeTeamId).map(t => <option key={t.team_id} value={t.team_id}>{t.team_name}</option>)}
            </select>
          </label>
          <button type="button" className="rl-start-btn" disabled={homeTeamId == null} onClick={() => start('options')}
            title="Two copies of your roster. Make a different move in each and see which one is better.">
            <span aria-hidden="true">⚖️</span> Two options
          </button>
          <span className="rl-start-gap" aria-hidden="true" />
          {canAdd && (
            <label className="rl-start-btn rl-start-pick rl-start-quiet rl-start-bare">
              <select
                aria-label="Add a roster"
                value=""
                onChange={e => {
                  const value = e.target.value
                  if (value === 'empty') commit(list => [...list, { id: newRosterId(), teamId: null, members: [] }])
                  else if (Number(value)) commit(list => [...list, { id: newRosterId(), teamId: Number(value), members: null }])
                }}
              >
                <option value="">+ Add a roster…</option>
                <option value="empty">An empty roster</option>
                {orderedTeams.map(t => <option key={t.team_id} value={t.team_id}>{fantasyTeamOptionLabel(t.team_name, t.team_id === myTeamId)}</option>)}
              </select>
            </label>
          )}
        </div>
        {homeTeamId == null && <p className="rl-new-hint">Pick your team in the top bar to use the ready-made analyses.</p>}
      </section>

      {settingsOpen && <section className="pr-filters rl-filters" aria-label="Roster Lab settings">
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
      </section>}
      </div>

      {settingsOpen && <CategoryWeightsPanel
        categories={categories}
        weights={savedWeights}
        onChange={setSavedWeights}
        note="Same sliders as Player Rankings, saved together. Player ranks and every Z on this page follow them. Set a category to 0 to punt it: it stops counting towards the categories a roster leads."
      />}

      {isLoading && <LoadingSpinner />}
      {error != null && <ErrorMessage message="Could not load the players." />}

      {data && (
        <div className={isFetching ? 'rl-body rl-body-busy' : 'rl-body'} data-count={view.length} style={{ '--rl-rows': boardRows.length } as React.CSSProperties}>
          {boardRows.length > 0 && (
            <RosterBoard
              rows={boardRows}
              categories={categories}
              reverseCategories={reverseCategories}
              counted={counted}
              active={finder}
              onCell={(id, cat) => setFinder(current => (current?.id === id && current.cat === cat ? null : { id, cat }))}
            />
          )}

          <div className="rl-cards" data-count={view.length}>
            {view.map((v, index) => {
              const other = view.length === 2 ? view[1 - index] : null
              return (
                <RosterCard
                  key={v.def.id}
                  letter={v.letter}
                  color={v.color}
                  def={v.def}
                  resolved={v.resolved}
                  summary={v.now.summary}
                  baseline={v.baseline}
                  zBefore={v.before?.summary.totalZ ?? null}
                  place={v.resolved.players.length > 0 ? v.now.places.total : null}
                  teams={teams}
                  myTeamId={myTeamId}
                  scored={scored}
                  categories={categories}
                  reverseCategories={reverseCategories}
                  spread={spread}
                  mode={mode}
                  size={size}
                  findBy={finder?.id === v.def.id ? finder.cat : null}
                  sendTo={other ? { letter: other.letter, has: key => other.resolved.players.some(p => p.key === key) } : null}
                  canCopy={canAdd && v.resolved.players.length > 0}
                  canRemove={rosters.length > 1}
                  onTeam={teamId => update(v.def.id, def => ({ ...def, teamId, members: null }))}
                  onName={name => setRosters(list => list.map(def => (def.id === v.def.id ? { ...def, name } : def)))}
                  onAdd={(player, replaceKey) => commit(list => addPlayerAcross(list, resolvedOf, v.def.id, player, replaceKey))}
                  onDrop={key => update(v.def.id, def => withoutPlayer(def, v.resolved, key))}
                  onSend={player => { if (other) commit(list => movePlayer(list, resolvedOf, v.def.id, other.def.id, player)) }}
                  onReset={() => update(v.def.id, def => ({ ...def, members: null }))}
                  onCopy={() => commit(list => [...list, copyOfRoster(v.def, v.resolved, `${v.name} · copy`)])}
                  onRemove={() => commit(list => list.filter(def => def.id !== v.def.id))}
                  onFindBy={cat => setFinder(cat == null ? null : { id: v.def.id, cat })}
                  onPreview={change => setPreview(change ? { id: v.def.id, ...change } : null)}
                />
              )
            })}
          </div>

          {columns.length > 0 && (
            <RosterCompare
              columns={columns}
              categories={categories}
              reverseCategories={reverseCategories}
              counted={counted}
              baselines={baselines}
              perPlayer={mode === 'per_player'}
            />
          )}
        </div>
      )}
    </div>
  )
}
