import { useEffect, useMemo, useRef, useState, type ReactNode, useId } from 'react'
import { DndContext, DragOverlay, MouseSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { useGetAllPlayersQuery, useGetTeamsListQuery } from '../../store/api/fantasyApi'
import type { CustomDateRange, TimePeriod } from '../../types/api'
import { useMyTeam } from '../../context/MyTeamContext'
import { usePersistedState } from '../../hooks/usePersistedState'
import { DEFAULT_CATEGORIES, PERCENTAGE_CATEGORIES, getRawValue, type RankingCategory } from '../../utils/playerRankings'
import { orderCategories } from '../../utils/statOrder'
import { fantasyTeamOptionLabel, leadWithMyTeam } from '../../myTeam/display'
import LoadingSpinner from '../LoadingSpinner'
import ErrorMessage from '../ErrorMessage'
import { PlayerHeadshot } from '../PlayerHeadshot'
import {
  EMPTY_SIDE, MODE_DECIMALS, NO_TRADE, playerKey, resolveSide, resolveTrade, scorePlayers, tradeEffect,
  type EffectMode, type ScoredPlayer, type Side, type Trade,
} from './rosterMath'
import { categoryChange, categoryValue } from './format'
import { TradeVersusRow } from '../../pages/Trade/components/TradeVersusRow'
import { maxZGap, pillClassForLabel } from '../../pages/Trade/components/tradeVersusMath'
import { useIsDarkTheme } from '../../hooks/useIsDarkTheme'
import '../../pages/Trade/trade-comparison.css'
import '../../mobile/mobile.css'
import './rosterLab.css'

const FREE_AGENTS = 'fa'
const MAX_OTHERS = 15
const MAX_MATCHES = 25

type DragFrom = 'mine' | 'other'

const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter(k => k !== key) : [...list, key])
const without = (list: string[], key: string) => list.filter(k => k !== key)

const signed = (z: number) => `${z >= 0 ? '+' : '−'}${Math.abs(z).toFixed(2)}`

/** A player's own numbers per game, one small cell per category, and his Z. */
function StatStrip({ player, categories }: { player: ScoredPlayer; categories: RankingCategory[] }) {
  return (
    <span className="rl-stats mr-num" aria-label={`${player.player.player_name}, per game`}>
      {categories.map(cat => {
        const value = getRawValue(player.player, cat, 'per_game')
        return (
          <span key={cat} className="rl-stat">
            <span className="rl-stat-label">{cat}</span>
            <span className="rl-stat-value">{PERCENTAGE_CATEGORIES.has(cat) ? (value * 100).toFixed(1) : value.toFixed(1)}</span>
          </span>
        )
      })}
      <span className={`rl-stat rl-stat-z${player.totalZ >= 0 ? ' rl-up' : ' rl-down'}`}>
        <span className="rl-stat-label">Z</span>
        <span className="rl-stat-value">{signed(player.totalZ)}</span>
      </span>
    </span>
  )
}

/** A player row that can be dragged into the trade with a mouse; the button does the same on any device. */
function PlayerRow({ player, from, lead, tags, action, dimmed, categories }: {
  player: ScoredPlayer
  categories: RankingCategory[]
  from: DragFrom
  lead?: ReactNode
  tags?: ReactNode
  action: ReactNode
  dimmed?: boolean
}) {
  // A player left out of the roster cannot go into the trade.
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: `${from}:${player.key}`, data: { key: player.key, from }, disabled: dimmed })
  return (
    <li ref={setNodeRef} className={`rl-player${dimmed ? ' rl-player-off' : ''}${isDragging ? ' rl-dragging' : ''}`}>
      {lead}
      <span className={`rl-player-pick${dimmed ? '' : ' rl-grab'}`} {...listeners}>
        <PlayerHeadshot playerId={player.player.player_id} size={28} />
        <span className="rl-player-text">
          <span className="rl-player-name">{player.player.player_name}{tags}</span>
          <span className="rl-player-sub">
            {player.player.pro_team} · {player.player.positions.join('/')}
            {from === 'other' && <> · <span className="rl-player-owner">{player.player.status === 'ONTEAM' ? player.player.fantasy_team_name ?? 'On a team' : 'Free agent'}</span></>}
          </span>
        </span>
      </span>
      {action}
      <StatStrip player={player} categories={categories} />
    </li>
  )
}

/** "Jordan Poole" as "Poole", so a name fits a narrow column. */
const shortName = (name: string) => {
  const [first, ...rest] = name.trim().split(/\s+/)
  return rest.length ? rest.join(' ') : first
}

/** The players in the trade side by side in one small table, per game. */
function TradedStats({ out, incoming, categories }: { out: ScoredPlayer[]; incoming: ScoredPlayer[]; categories: RankingCategory[] }) {
  const rows = [...out.map(p => ['give', p] as const), ...incoming.map(p => ['get', p] as const)]
  return (
    <div className="rl-traded">
      <table className="rl-traded-table mr-num">
        <caption className="rl-traded-caption">Games played, and per game</caption>
        <thead>
          <tr>
            <th scope="col" className="rl-traded-name">Player</th>
            <th scope="col" className="rl-traded-gp">GP</th>
            <th scope="col">MIN</th>
            {categories.map(cat => <th key={cat} scope="col">{cat}</th>)}
            <th scope="col" className="rl-traded-z">Z</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([side, p]) => (
            <tr key={`${side}:${p.key}`} className={`rl-traded-${side}`}>
              <th scope="row" className="rl-traded-name">
                <span className="rl-traded-mark" aria-hidden="true">{side === 'give' ? '−' : '+'}</span>
                <span className="rl-traded-player rl-traded-short">{shortName(p.player.player_name)}</span>
                <span className="rl-traded-player rl-traded-full">{p.player.player_name}</span>
                <span className="rl-sr">{side === 'give' ? ', you give' : ', you get'}</span>
              </th>
              <td>{p.player.stats.gp}</td>
              <td className="rl-traded-split">{(p.player.stats.minutes / Math.max(p.player.stats.gp, 1)).toFixed(1)}</td>
              {categories.map(cat => {
                const value = getRawValue(p.player, cat, 'per_game')
                return <td key={cat}>{PERCENTAGE_CATEGORIES.has(cat) ? (value * 100).toFixed(1) : value.toFixed(1)}</td>
              })}
              <td className={p.totalZ >= 0 ? 'rl-up' : 'rl-down'}>{signed(p.totalZ)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function TradeZone({ dragging, children }: { dragging: DragFrom | null; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'trade' })
  const target = dragging == null ? '' : dragging === 'mine' ? ' rl-trade-to-give' : ' rl-trade-to-get'
  return (
    <section ref={setNodeRef} className={`rl-card rl-trade${target}${isOver ? ' rl-trade-over' : ''}`} aria-label="The trade">
      {children}
    </section>
  )
}

function Chips({ players, empty, onRemove }: { players: ScoredPlayer[]; empty: string; onRemove: (key: string) => void }) {
  if (players.length === 0) return <p className="rl-slot">{empty}</p>
  return (
    <ul className="rl-chips">
      {players.map(s => (
        <li key={s.key} className="rl-chip">
          <PlayerHeadshot playerId={s.player.player_id} size={32} />
          <span className="rl-chip-text">
            <span className="rl-player-name">{s.player.player_name}</span>
            <span className="rl-player-sub">{s.player.pro_team} · {s.player.positions.join('/')}</span>
            <span className="rl-chip-owner">
              <span className="rl-chip-team">{s.player.status === 'ONTEAM' ? s.player.fantasy_team_name ?? 'On a team' : 'Free agent'}</span>
              <span className={`rl-chip-z mr-num${s.totalZ >= 0 ? ' rl-up' : ' rl-down'}`}>Z {signed(s.totalZ)}</span>
            </span>
          </span>
          <button type="button" className="rl-x" aria-label={`Take ${s.player.player_name} out of the trade`} onClick={() => onRemove(s.key)}>×</button>
        </li>
      ))}
    </ul>
  )
}

const mean = (values: number[]) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null)
const signedZ = (z: number | null) => (z == null ? '—' : `${z >= 0 ? '+' : ''}${z.toFixed(2)}`)

/** One side of the before/after table: how many players, and their average Z. */
function RosterSideCard({ title, players, align }: { title: string; players: ScoredPlayer[]; align: 'left' | 'right' }) {
  return (
    <div className={`rl-ba-side rl-ba-side-${align}`}>
      <span className="rl-ba-title">{title}</span>
      <span className="rl-ba-meta">
        <b className="mr-num">{players.length}</b> players · avg Z <b className="mr-num">{signedZ(mean(players.map(s => s.totalZ)))}</b>
      </span>
    </div>
  )
}

/** Phones, where no list sits beside the trade: one field to type a name in, or to tap and pick from the list it opens. */
function PlayerPicker({ label, pool, searchPool = pool, onPick }: {
  label: string
  /** Shown when nothing is typed. */
  pool: ScoredPlayer[]
  /** Looked through once a name is typed. */
  searchPool?: ScoredPlayer[]
  onPick: (key: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])
  const term = text.trim().toLowerCase()
  const shown = (term.length >= 2 ? searchPool.filter(s => s.player.player_name.toLowerCase().includes(term)) : pool).slice(0, MAX_MATCHES)
  return (
    <div ref={rootRef} className="rl-picker rl-phone-only">
      <input
        type="search"
        className="rl-add-input rl-picker-input"
        role="combobox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-autocomplete="list"
        aria-label={`${label}: type a name or pick from the list`}
        placeholder="Search or pick"
        value={text}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={e => {
          // Closes the list and keeps what was typed, instead of the field's own clear-on-Escape.
          if (e.key === 'Escape' && open) { e.preventDefault(); setOpen(false) }
        }}
        onChange={e => { setText(e.target.value); setOpen(true) }}
      />
      {open && (
        <div className="rl-picker-panel">
          <ul id={listId} className="rl-matches" role="listbox" aria-label={label}>
            {shown.length === 0 && <li className="rl-empty">No player found.</li>}
            {shown.map(s => (
              <li key={s.key} role="presentation">
                <button type="button" role="option" aria-selected={false} className="rl-match" onClick={() => { onPick(s.key); setOpen(false); setText('') }}>
                  <PlayerHeadshot playerId={s.player.player_id} size={28} />
                  <span className="rl-player-text">
                    <span className="rl-player-name">{s.player.player_name}</span>
                    <span className="rl-player-sub">
                      {s.player.pro_team} · {s.player.status === 'ONTEAM' ? s.player.fantasy_team_name ?? 'On a team' : 'Free agent'}
                    </span>
                  </span>
                  <span className={`rl-match-z mr-num${s.totalZ >= 0 ? ' rl-up' : ' rl-down'}`}>Z {signed(s.totalZ)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** A trade handed over from the Trade Analyzer: whose roster it is, who leaves and who comes. */
export interface TradeEffectPreset {
  teamId: number
  give: string[]
  get: string[]
  timePeriod?: TimePeriod
  customRange?: CustomDateRange | null
}

/** My roster, a trade I would make, and what it does to my roster category by category. */
export function TradeImpact({ timePeriod, customRange, preset = null }: {
  timePeriod: TimePeriod
  customRange: CustomDateRange | null
  preset?: TradeEffectPreset | null
}) {
  const [roster, setRoster] = usePersistedState<Side>('rosterLab.roster', EMPTY_SIDE)
  const [trade, setTrade] = usePersistedState<Trade>('rosterLab.trade', NO_TRADE)
  const [savedSource, setSource] = usePersistedState<string>('rosterLab.source', FREE_AGENTS)
  const [mode, setMode] = usePersistedState<EffectMode>('rosterLab.mode', 'average')
  const decimals = MODE_DECIMALS[mode]
  const [search, setSearch] = useState('')
  const dark = useIsDarkTheme()
  // Phones: the two long lists start folded; the trade box has its own pickers.
  const [rosterOpen, setRosterOpen] = useState(false)
  const [othersOpen, setOthersOpen] = useState(false)
  const [dragging, setDragging] = useState<{ player: ScoredPlayer; from: DragFrom } | null>(null)

  const customParams = timePeriod === 'custom' && customRange ? { start: customRange.start, end: customRange.end } : {}
  const { data: teams = [] } = useGetTeamsListQuery()
  const { data, isLoading, isFetching, error } = useGetAllPlayersQuery({ page: 1, limit: 1200, time_period: timePeriod, ...customParams })
  const { myTeamId } = useMyTeam()
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }))

  // A handed-over trade replaces what was here: that team's whole roster, and the trade as built.
  const applied = useRef(false)
  useEffect(() => {
    if (applied.current || !preset) return
    applied.current = true
    const giving = new Set(preset.give)
    setRoster(current => (current.teamId === preset.teamId
      ? { ...current, off: current.off.filter(key => !giving.has(key)) }
      : { ...EMPTY_SIDE, teamId: preset.teamId }))
    setTrade({ give: preset.give, get: preset.get })
  }, [preset, setRoster, setTrade])

  // First visit: my team's roster, ready for a trade.
  const seeded = useRef(false)
  useEffect(() => {
    if (seeded.current || myTeamId == null || preset) return
    seeded.current = true
    setRoster(current => (current.teamId == null && current.added.length === 0 ? { ...EMPTY_SIDE, teamId: myTeamId } : current))
  }, [myTeamId, preset, setRoster])

  // A saved source that is my own team now, or a team that is gone, reads as the free agents.
  const source = teams.some(t => String(t.team_id) === savedSource && t.team_id !== roster.teamId) ? savedSource : FREE_AGENTS

  const categories: RankingCategory[] = useMemo(
    () => orderCategories(data?.categories?.length ? data.categories : DEFAULT_CATEGORIES),
    [data],
  )
  const reverseCategories = useMemo(() => new Set(data?.reverse_categories ?? []), [data])
  const scored = useMemo(() => scorePlayers(data?.players ?? [], categories, reverseCategories), [data, categories, reverseCategories])

  const mine = useMemo(() => resolveSide(roster, scored), [roster, scored])
  const deal = useMemo(() => resolveTrade(mine.counted, trade, scored, mine.listed), [mine, trade, scored])
  const rows = useMemo(
    () => tradeEffect(mine.counted, deal, categories, reverseCategories, mode),
    [mine, deal, categories, reverseCategories, mode],
  )
  // Rostered players with no game in the period: shown, never counted.
  const idle = useMemo(() => {
    if (roster.teamId == null) return []
    const known = new Set(scored.map(s => s.key))
    return (data?.players ?? [])
      .filter(p => p.status === 'ONTEAM' && p.team_id === roster.teamId && !known.has(playerKey(p)))
      .map(p => p.player_name)
  }, [roster.teamId, scored, data])

  const listedKeys = useMemo(() => new Set(mine.listed.map(s => s.key)), [mine])
  const term = search.trim().toLowerCase()
  const others = useMemo(() => {
    const pool = scored.filter(s => !listedKeys.has(s.key))
    // A typed name looks through every player; otherwise the chosen team's roster, or the best free agents.
    const shown = term.length >= 2
      ? pool.filter(s => s.player.player_name.toLowerCase().includes(term))
      : source === FREE_AGENTS
        ? pool.filter(s => s.player.status !== 'ONTEAM')
        : pool.filter(s => s.player.status === 'ONTEAM' && s.player.team_id === Number(source))
    return shown.slice(0, MAX_OTHERS)
  }, [scored, listedKeys, term, source])

  const give = (key: string) => setTrade(t => (t.give.includes(key) ? t : { ...t, give: [...t.give, key] }))
  // A player put into the trade again counts again.
  const get = (key: string) => setTrade(t => (t.get.includes(key) ? t : { ...t, get: [...t.get, key], afterOff: without(t.afterOff ?? [], key) }))
  const countAfter = (key: string, countedByDefault: boolean) => setTrade(t => (countedByDefault
    ? { ...t, afterOff: toggle(t.afterOff ?? [], key) }
    : { ...t, afterOn: toggle(t.afterOn ?? [], key) }))
  const onDragEnd = (event: DragEndEvent) => {
    setDragging(null)
    if (event.over?.id !== 'trade') return
    const dragged = event.active.data.current as { key: string; from: DragFrom } | undefined
    if (!dragged) return
    if (dragged.from === 'mine') give(dragged.key)
    else get(dragged.key)
  }

  const hasTrade = deal.out.length > 0 || deal.in.length > 0
  // Z follows the switch: the players' average, or the players added up.
  const zOf = (players: ScoredPlayer[], cat: RankingCategory) => {
    const values = players.map(p => p.zScores[cat] ?? 0)
    return mode === 'total' ? values.reduce((sum, z) => sum + z, 0) : mean(values)
  }
  const zScale = maxZGap(categories.map(cat => [zOf(deal.after, cat), zOf(mine.counted, cat)]))
  const better = rows.filter(r => r.change === 1).map(r => r.cat)
  const worse = rows.filter(r => r.change === -1).map(r => r.cat)
  const same = rows.filter(r => r.change === 0).map(r => r.cat)
  const off = new Set(roster.off)
  const canGive = mine.counted.filter(s => !trade.give.includes(s.key))
  const canGet = scored.filter(s => !listedKeys.has(s.key) && !trade.get.includes(s.key))
  const orderedTeams = leadWithMyTeam(teams, myTeamId)

  if (isLoading) return <LoadingSpinner />
  if (error != null) return <ErrorMessage message="Could not load the players." />
  if (!data) return null

  return (
    <DndContext
      sensors={sensors}
      onDragStart={event => {
        const dragged = event.active.data.current as { key: string; from: DragFrom } | undefined
        const player = dragged && scored.find(s => s.key === dragged.key)
        setDragging(dragged && player ? { player, from: dragged.from } : null)
      }}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
    >
      <div className={`rl-page mr-root${isFetching ? ' rl-body-busy' : ''}`}>
        <section className={`rl-card rl-roster${rosterOpen ? '' : ' rl-folded'}`} aria-label="Your roster">
          <header className="rl-side-head">
            <h2 className="rl-h2">Your roster</h2>
            <span className="rl-side-count">{mine.counted.length} players</span>
            {mine.changed && <button type="button" className="rl-link" onClick={() => setRoster(r => ({ ...EMPTY_SIDE, teamId: r.teamId }))}>Reset</button>}
          </header>
          <select
            className="rl-select"
            aria-label="Your team"
            value={roster.teamId ?? ''}
            onChange={e => {
              setRoster({ ...EMPTY_SIDE, teamId: e.target.value ? Number(e.target.value) : null })
              setTrade(NO_TRADE)
            }}
          >
            <option value="">{teams.length ? 'Pick your team' : 'Loading teams…'}</option>
            {orderedTeams.map(t => (
              <option key={t.team_id} value={t.team_id}>{fantasyTeamOptionLabel(t.team_name, t.team_id === myTeamId)}</option>
            ))}
          </select>
          <p className="rl-note rl-fold-body">Untick a player who is not part of your roster for this check.</p>
          <button type="button" className="rl-fold" aria-expanded={rosterOpen} onClick={() => setRosterOpen(o => !o)}>
            {rosterOpen ? 'Hide the roster' : `Show the roster (${mine.listed.length})`}
          </button>
          <ul className="rl-players">
            {mine.listed.map(s => {
              const counted = !off.has(s.key)
              const inTrade = counted && trade.give.includes(s.key)
              return (
                <PlayerRow
                  key={s.key}
                  player={s}
                  categories={categories}
                  from="mine"
                  dimmed={!counted}
                  lead={(
                    <input type="checkbox" className="rl-check" checked={counted} aria-label={`${s.player.player_name} counts in my roster`}
                      onChange={() => {
                        setRoster(r => ({ ...r, off: toggle(r.off, s.key) }))
                        if (counted) setTrade(t => ({ ...t, give: without(t.give, s.key) }))
                      }} />
                  )}
                  tags={(
                    <>
                      {s.player.injured && <span className="rl-tag rl-tag-inj">Injured</span>}
                      {mine.addedKeys.has(s.key) && <span className="rl-tag rl-tag-added">Added</span>}
                      {inTrade && <span className="rl-tag rl-tag-out">Giving</span>}
                    </>
                  )}
                  action={counted && !inTrade && (
                    <button type="button" className="rl-move" aria-label={`Give ${s.player.player_name}`} onClick={() => give(s.key)}>Give →</button>
                  )}
                />
              )
            })}
            {idle.map(name => (
              <li key={name} className="rl-player rl-player-off">
                <input type="checkbox" className="rl-check" checked={false} disabled aria-label={`${name}: no games in this period`} />
                <span className="rl-player-pick">
                  <span className="rl-player-text">
                    <span className="rl-player-name">{name}</span>
                    <span className="rl-player-sub">No games in this period</span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {mine.listed.length === 0 && idle.length === 0 && <p className="rl-empty">Pick your team to see its roster.</p>}
        </section>

        <div className="rl-middle">
          <TradeZone dragging={dragging?.from ?? null}>
            <div className="rl-trade-side rl-trade-give">
              <h2 className="rl-side-title"><span className="rl-side-mark" aria-hidden="true">−</span>You give</h2>
              <span className="rl-select rl-team-name rl-phone-only">
                {orderedTeams.find(t => t.team_id === roster.teamId)?.team_name ?? 'Pick your team above'}
              </span>
              <PlayerPicker label="Add a player you give" pool={canGive} onPick={give} />
              <Chips players={deal.out} empty="Drag a player from your roster here, or press Give →" onRemove={key => setTrade(t => ({ ...t, give: without(t.give, key) }))} />
            </div>
            <span className="rl-swap" aria-hidden="true">⇄</span>
            <div className="rl-trade-side rl-trade-get">
              <h2 className="rl-side-title"><span className="rl-side-mark" aria-hidden="true">+</span>You get</h2>
              <select className="rl-select rl-phone-only" aria-label="Where the player comes from" value={source} onChange={e => setSource(e.target.value)}>
                <option value={FREE_AGENTS}>Free agents</option>
                {orderedTeams.filter(t => t.team_id !== roster.teamId).map(t => (
                  <option key={t.team_id} value={t.team_id}>{t.team_name}</option>
                ))}
              </select>
              <PlayerPicker
                label="Add a player you get"
                pool={canGet.filter(s => (source === FREE_AGENTS ? s.player.status !== 'ONTEAM' : s.player.status === 'ONTEAM' && s.player.team_id === Number(source)))}
                searchPool={canGet}
                onPick={get}
              />
              <Chips players={deal.in} empty="Drag a player from the list here, or press ← Get" onRemove={key => setTrade(t => ({ ...t, get: without(t.get, key) }))} />
            </div>
            {hasTrade && <TradedStats out={deal.out} incoming={deal.in} categories={categories} />}
            {hasTrade && <button type="button" className="rl-link rl-clear" onClick={() => setTrade(NO_TRADE)}>Clear the trade</button>}
          </TradeZone>

          {hasTrade && (
            <section className="rl-card rl-after" aria-label="Your roster after the trade">
              <details open>
                <summary className="rl-after-head">
                  <span className="rl-h2">Your roster after the trade</span>
                  <span className="rl-side-count">{deal.after.length} players</span>
                  {deal.held.some(h => h.counted !== h.countedByDefault) && (
                    <button type="button" className="rl-link" onClick={() => setTrade(t => ({ give: t.give, get: t.get }))}>Reset</button>
                  )}
                </summary>
                <p className="rl-note">Tick who counts once the trade is done.</p>
                <ul className="rl-players">
                  {deal.held.map(({ player: p, joins, counted, countedByDefault }) => (
                    <li key={p.key} className={`rl-player${joins ? ' rl-after-in' : ''}${counted ? '' : ' rl-player-off'}`}>
                      <input type="checkbox" className="rl-check" checked={counted} aria-label={`${p.player.player_name} counts after the trade`}
                        onChange={() => countAfter(p.key, countedByDefault)} />
                      <span className="rl-player-pick rl-after-pick">
                        <PlayerHeadshot playerId={p.player.player_id} size={28} />
                        <span className="rl-player-text">
                          <span className="rl-player-name">
                            {p.player.player_name}
                            {joins && <span className="rl-tag rl-tag-in">In</span>}
                          </span>
                          <span className="rl-player-sub">{p.player.pro_team} · {p.player.positions.join('/')}</span>
                        </span>
                      </span>
                      <StatStrip player={p} categories={categories} />
                    </li>
                  ))}
                  {deal.out.map(p => (
                    <li key={p.key} className="rl-player rl-after-out">
                      <span className="rl-player-pick rl-after-pick">
                        <PlayerHeadshot playerId={p.player.player_id} size={28} />
                        <span className="rl-player-text">
                          <span className="rl-player-name">{p.player.player_name}<span className="rl-tag rl-tag-gone">Out</span></span>
                          <span className="rl-player-sub">{p.player.pro_team} · {p.player.positions.join('/')}</span>
                        </span>
                      </span>
                      <StatStrip player={p} categories={categories} />
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          )}

          <section className="rl-card rl-result" aria-label="What the trade does to your roster">
            {!hasTrade && <p className="rl-prompt">Put players into the trade to see what it does to your roster.</p>}
            {hasTrade && (
              <>
                <div className="rl-summary">
                  <h2 className="rl-verdict">
                    {better.length === 0 && worse.length === 0 ? 'This trade changes nothing' : 'What the trade does'}
                  </h2>
                  <div className="rl-badges">
                    <span className="rl-badge rl-badge-up"><b className="mr-num">{better.length}</b> better</span>
                    <span className="rl-badge rl-badge-down"><b className="mr-num">{worse.length}</b> worse</span>
                    {same.length > 0 && <span className="rl-badge"><b className="mr-num">{same.length}</b> same</span>}
                  </div>
                  <div className="rl-mode" role="group" aria-label="How the roster's stats are read">
                    <button type="button" className="rl-mode-option" aria-pressed={mode === 'average'} onClick={() => setMode('average')}>Avg / player</button>
                    <button type="button" className="rl-mode-option" aria-pressed={mode === 'total'} onClick={() => setMode('total')}>Total</button>
                  </div>
                </div>

                <div className={`tc-shell tc-shell--pro rl-ba${dark ? '' : ' tc-shell--light'}`}>
                  <div className="rl-ba-head">
                    <RosterSideCard title="After the trade" players={deal.after} align="left" />
                    <RosterSideCard title="Before the trade" players={mine.counted} align="right" />
                  </div>
                  <div className="rl-ba-rows">
                    <div className="tc-stat-row__bar tc-stat-row__bar--head" aria-hidden>
                      <span>Cat</span>
                      <span className="tc-stat-block--left">{mode === 'total' ? 'Total' : <><span className="tc-head-wide">Avg / player</span><span className="tc-head-narrow">Avg</span></>}</span>
                      <span className="tc-z-head">Z</span>
                      <span className="tc-z-head">Change</span>
                      <span className="tc-z-head">Z</span>
                      <span className="tc-stat-block--right">{mode === 'total' ? 'Total' : <><span className="tc-head-wide">Avg / player</span><span className="tc-head-narrow">Avg</span></>}</span>
                    </div>
                    {rows.map(row => (
                      <TradeVersusRow
                        key={row.cat}
                        label={`${row.cat}${row.change === 0 ? '' : ` ${row.change === 1 ? '▲' : '▼'} ${categoryChange(row.cat, row.delta, decimals)}`}`}
                        pillClass={`${pillClassForLabel(row.cat) ?? ''}${row.change === 1 ? ' rl-ba-up' : row.change === -1 ? ' rl-ba-down' : ''}`}
                        vsStyle="slider"
                        left={{ main: categoryValue(row.cat, row.after, decimals), z: zOf(deal.after, row.cat) }}
                        right={{ main: categoryValue(row.cat, row.before, decimals), z: zOf(mine.counted, row.cat) }}
                        mainWinner={row.change === 0 ? null : row.change === 1 ? 0 : 1}
                        maxZGap={zScale}
                      />
                    ))}
                  </div>
                </div>
                <p className="rl-note">
                  {mode === 'total' ? "The roster's players added up, per game" : 'Average per player, per game'}; FG% and FT% are the roster's makes over attempts. Z is {mode === 'total' ? "the roster's players added up" : "the average of the roster's players"}, and the bar points to the better side.
                </p>
              </>
            )}
          </section>
        </div>

        <section className={`rl-card rl-others${othersOpen || search.trim() ? '' : ' rl-folded'}`} aria-label="Players you can get">
          <header className="rl-side-head">
            <h2 className="rl-h2">Get from</h2>
          </header>
          <select className="rl-select" aria-label="Where the players come from" value={source} onChange={e => setSource(e.target.value)}>
            <option value={FREE_AGENTS}>Free agents</option>
            {orderedTeams.filter(t => t.team_id !== roster.teamId).map(t => (
              <option key={t.team_id} value={t.team_id}>{t.team_name}</option>
            ))}
          </select>
          <input type="search" className="rl-add-input" placeholder="Or find any player by name" aria-label="Find a player by name"
            value={search} onChange={e => setSearch(e.target.value)} />
          <button type="button" className="rl-fold" aria-expanded={othersOpen} onClick={() => setOthersOpen(o => !o)}>
            {othersOpen ? 'Hide the list' : 'Show the list'}
          </button>
          <ul className="rl-players">
            {others.map(s => {
              const inTrade = trade.get.includes(s.key)
              return (
                <PlayerRow
                  key={s.key}
                  player={s}
                  categories={categories}
                  from="other"
                  tags={(
                    <>
                      {s.player.injured && <span className="rl-tag rl-tag-inj">Injured</span>}
                      {inTrade && <span className="rl-tag rl-tag-added">Getting</span>}
                    </>
                  )}
                  action={!inTrade && (
                    <button type="button" className="rl-move" aria-label={`Get ${s.player.player_name}`} onClick={() => get(s.key)}>← Get</button>
                  )}
                />
              )
            })}
          </ul>
          {others.length === 0 && <p className="rl-empty">No player found.</p>}
        </section>
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="rl-chip rl-drag-chip mr-root">
            <PlayerHeadshot playerId={dragging.player.player.player_id} size={24} />
            <span className="rl-player-name">{dragging.player.player.player_name}</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
