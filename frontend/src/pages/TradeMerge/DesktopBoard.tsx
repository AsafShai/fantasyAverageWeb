import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import {
  FA, addFreeAgents, addTeam, dealSummary, defaultDestination, destinations, dropOn, faShown, ownerLane, removeFreeAgents,
  removeMove, removeTeam, rosterChange, setDestination, swapTeam, tick, type LaneId, type Move, type PickContext,
} from './dealModel'
import { destinationText, infoLine } from './analysis'
import { playedInPeriod } from './scoreTrade'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import { useMyTeam } from '../../context/MyTeamContext'
import { fantasyTeamOptionLabel, leadWithMyTeam } from '../../myTeam/display'
import { useTM } from './context'
import { FindDropdown, FindRow, RankStrip, SearchIcon, StatTiles, TeamLabel } from './shared'
import { matchPlayers, orderDestinations, useLanes } from './helpers'

type Pick = (PickContext & { q: string }) | null

interface DragState {
  key: string
  owner: LaneId
}

type Dnd = {
  drag: DragState | null
  over: LaneId | null
  start: (s: DragState, e: DragEvent) => void
  end: () => void
  zone: (id: LaneId) => {
    onDragOver: (e: DragEvent) => void
    onDragLeave: (e: DragEvent) => void
    onDrop: (e: DragEvent) => void
  }
}

/**
 * Desktop: the phone's layout in one column. The deal on top (a league search,
 * then a card per team with its own "Add players to send" list), the tabs under it.
 * A player in the deal can still be dragged onto another team's card.
 */
export function DesktopBoard({ analysis }: { analysis: ReactNode }) {
  const { deal, setDeal } = useTM()
  const [drag, setDrag] = useState<DragState | null>(null)
  const [over, setOver] = useState<LaneId | null>(null)
  // The state fades the row once the browser has its drag image; the ref is what drops read, at once.
  const dragRef = useRef<DragState | null>(null)

  // The side lists are gone: a list or drop picked there in an older visit no longer steers the deal.
  useEffect(() => {
    if (deal.poolL != null || deal.poolR != null || deal.dropAt != null) setDeal(d => ({ ...d, poolL: null, poolR: null, dropAt: null }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const dnd: Dnd = {
    drag,
    over,
    start: (state, e) => {
      try { e.dataTransfer.setData('text/plain', state.key); e.dataTransfer.effectAllowed = 'move' } catch { /* no data transfer */ }
      dragRef.current = state
      setTimeout(() => { if (dragRef.current === state) setDrag(state) }, 0)
    },
    end: () => { dragRef.current = null; setDrag(null); setOver(null) },
    zone: (id: LaneId) => ({
      onDragOver: (e: DragEvent) => {
        if (!dragRef.current) return
        e.preventDefault()
        try { e.dataTransfer.dropEffect = 'move' } catch { /* no data transfer */ }
        if (over !== id) setOver(id)
      },
      onDragLeave: (e: DragEvent) => {
        const to = e.relatedTarget as Node | null
        if (to && (e.currentTarget as Node).contains(to)) return
        if (over === id) setOver(null)
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        const current = dragRef.current
        dragRef.current = null
        setDrag(null)
        setOver(null)
        // On another team: he goes there. On his own team: he leaves the deal.
        if (current) setDeal(d => dropOn(d, id, current.key, current.owner))
      },
    }),
  }

  return (
    <div className="tm-one">
      <DealCard dnd={dnd} />
      {analysis}
    </div>
  )
}

/** "The deal": a search for any player, one card per team (and Free agents), then a team to add. */
function DealCard({ dnd }: { dnd: Dnd }) {
  const { data, deal, setDeal } = useTM()
  const { myTeamId, isMyTeam } = useMyTeam()
  const lanes = useLanes()
  // One list open at a time: the league search ('ALL'), a team's list, or the free agents.
  const [pick, setPick] = useState<Pick>(null)
  const close = () => setPick(null)
  const free = leadWithMyTeam(data.teams.filter(t => !deal.teams.includes(t.team_id)), myTeamId)
  const faIn = faShown(deal)
  const empty = !deal.teams.length && !faIn
  const slot = deal.teams.length + (faIn ? 1 : 0) < 2
  const partnerOptions = [
    ...free.map(t => ({ value: String(t.team_id), label: fantasyTeamOptionLabel(t.team_name, isMyTeam(t.team_id)) })),
    ...(faIn ? [] : [{ value: String(FA), label: 'Free agents' }]),
  ]
  const onPartner = (v: string) => {
    if (!v) return
    const id = Number(v)
    if (id === FA) { setDeal(addFreeAgents); setPick({ at: FA, q: '' }) } else { setDeal(d => addTeam(d, id)); setPick({ at: id, q: '' }) }
  }
  // A team's list stays open so several players can be ticked (Done or a click outside closes it);
  // a pick from the league search closes it, so the deal is in view again.
  const toggle = (key: string, owner: LaneId) => { setDeal(d => tick(d, key, owner, { phone: true, pick })) }
  const searchOpen = pick?.at === 'ALL' && pick.q.trim().length > 0
  const matches = searchOpen ? matchPlayers(data.scored, pick!.q, data.totalZ) : []

  return (
    <section className="tm-card" aria-label="The deal">
      <div className="tm-ch">
        <h2 className="tm-h2">The deal</h2>
        <span className="tm-meta">{empty ? 'Nothing picked yet' : dealSummary(deal)}</span>
      </div>
      <div className={`tm-gsearch${pick?.at === 'ALL' ? ' on' : ''}`}>
        <label className="tm-findbox">
          <SearchIcon />
          <input
            type="search"
            aria-label="Search any player in the league to add"
            placeholder="Search any player in the league to add"
            value={pick?.at === 'ALL' ? pick.q : ''}
            onChange={e => (e.target.value.trim() ? setPick({ at: 'ALL', q: e.target.value }) : close())}
            onKeyDown={e => { if (e.key === 'Escape') close() }}
          />
          {searchOpen && <button type="button" className="tm-fx" aria-label="Clear the search" onClick={close}>×</button>}
        </label>
        {searchOpen && (
          <FindDropdown
            rows={matches.slice(0, 8).map(s => <FindRow key={s.key} s={s} showOwner tiles onToggle={() => { toggle(s.key, ownerLane(s.player)); close() }} />)}
            more={matches.length > 8 ? `${matches.length - 8} more: type a name` : ''}
            empty="No player by that name."
            onClose={close}
          />
        )}
      </div>
      {lanes.length > 0 && (
        <div className="tm-lanes">
          {lanes.map(id => <Lane key={id} id={id} dnd={dnd} pick={pick} setPick={setPick} toggle={toggle} />)}
        </div>
      )}
      {slot && (
        <div className={`tm-slot${empty ? ' first' : ''}`}>
          <p className="tm-slotk">{!deal.teams.length ? (faIn ? 'Who picks them up?' : 'Team') : 'Trade with'}</p>
          <select className="tm-tsel" aria-label={!deal.teams.length ? 'Choose a team' : 'Trade with'} value="" onChange={e => onPartner(e.target.value)}>
            <option value="">Choose a team...</option>
            {partnerOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {empty && <p className="tm-slothint">Choose a team and add its players, or search any player above.</p>}
        </div>
      )}
      {!slot && partnerOptions.length > 0 && (
        <label className="tm-addteam">
          <span>+ Add a team or free agents</span>
          <select aria-label="Add a team or free agents to the deal" value="" onChange={e => onPartner(e.target.value)}>
            <option value="">Choose a team...</option>
            {partnerOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      )}
      {pick && <div className="tm-fcatch" aria-hidden="true" onClick={close} />}
    </section>
  )
}

/** One team's card in the deal (or the Free agents card): ranks, Sends, its own player list, Gets, over-full and open-spot notes. */
function Lane({ id, dnd, pick, setPick, toggle }: {
  id: LaneId
  dnd: Dnd
  pick: Pick
  setPick: (p: Pick) => void
  toggle: (key: string, owner: LaneId) => void
}) {
  const { data, deal, setDeal, laneName, playerOf, scoredOf } = useTM()
  const { myTeamId, isMyTeam } = useMyTeam()
  const isFa = id === FA
  const open = pick?.at === id
  const sends = deal.moves.filter(m => m.from === id)
  const gets = deal.moves.filter(m => m.to === id && m.to != null)
  const change = isFa ? 0 : rosterChange(deal, id)
  const rosterSize = isFa ? 0 : data.scored.filter(s => s.player.status === 'ONTEAM' && s.player.team_id === id).length
  const pool = data.scored.filter(s => ownerLane(s.player) === id)
  const matches = open ? matchPlayers(pool, pick!.q, data.totalZ) : []
  const limit = isFa ? 10 : 20
  const placeholder = open && pick?.drop ? 'Pick who to drop...' : isFa ? 'Add free agents...' : 'Add players to send...'
  let hint: string
  if (isFa) {
    const by = defaultDestination(deal.teams, FA, pick?.dest ?? deal.faFor)
    hint = by != null ? `Picked up by ${laneName(by)}.${deal.teams.length > 1 ? ' You can change it on the player.' : ''}` : 'They wait until a team joins to pick them up.'
  } else {
    const to = defaultDestination(deal.teams, id)
    hint = pick?.drop ? `Pick who ${laneName(id)} drops to waivers.`
      : to != null ? `They go to ${laneName(to)}.${deal.teams.length > 2 ? ' You can change it on the player.' : ''}` : 'They wait until another team joins.'
  }
  const teamOptions = leadWithMyTeam(data.teams.filter(t => t.team_id === id || !deal.teams.includes(t.team_id)), myTeamId)
  const drag = dnd.drag
  const self = drag != null && drag.owner === id
  const tip = !drag ? '' : self ? 'Drop: he leaves the deal' : isFa ? 'Drop: dropped to waivers' : `Drop: ${laneName(id)}${drag.owner === FA ? ' picks him up' : ' gets him'}`

  const row = (m: Move, kind: 'send' | 'get') => {
    const player = playerOf(m.key)
    if (!player) return null
    const options = orderDestinations(destinations(deal, m.from), myTeamId)
    const scored = scoredOf(m.key)
    const rank = scored && playedInPeriod(player) ? (data.rankOf(player) ?? (scored.rank > 0 ? scored.rank : null)) : null
    return (
      <div
        key={`${kind}-${m.key}`}
        className={`tm-mv${drag?.key === m.key ? ' dragging' : ''}`}
        draggable
        onDragStart={e => dnd.start({ key: m.key, owner: m.from }, e)}
        onDragEnd={dnd.end}
      >
        <PlayerHeadshot playerId={player.player_id} size={40} />
        <span className="tm-who2"><b>{player.player_name}</b><span>{infoLine(player, rank)}</span></span>
        {kind === 'send' && (m.to != null && options.length > 1 ? (
          <select
            className={`tm-dest${m.to === FA ? ' drop' : ''}`}
            aria-label={m.from === FA ? `Who picks up ${player.player_name}` : `Where ${player.player_name} goes`}
            value={String(m.to)}
            onChange={e => setDeal(d => setDestination(d, m.key, Number(e.target.value)))}
          >
            {options.map(t => <option key={t} value={t}>{m.from === FA ? `Picked up by ${fantasyTeamOptionLabel(laneName(t), isMyTeam(t))}` : `→ ${t === FA ? 'Waivers' : fantasyTeamOptionLabel(laneName(t), isMyTeam(t))}`}</option>)}
          </select>
        ) : m.from === FA && m.to != null ? (
          <span className="tm-dtag">Picked up by {laneName(m.to)}</span>
        ) : (
          <span className="tm-dtag">{m.to == null ? (m.from === FA ? 'Waits for a team' : 'Waits for another team') : destinationText(m.to, laneName)}</span>
        ))}
        {kind === 'get' && <span className="tm-ftag" title={`From ${laneName(m.from)}`}>← {laneName(m.from)}</span>}
        <button type="button" className="tm-x" aria-label={`Take ${player.player_name} out of the deal`} onClick={() => setDeal(d => removeMove(d, m.key))}>×</button>
        {scored && <StatTiles s={scored} className="tm-mvtiles" />}
      </div>
    )
  }

  return (
    <section
      className={`tm-lane${drag ? ' dz' : ''}${dnd.over === id ? (self ? ' dzself' : ' dzover') : ''}${open ? ' picking' : ''}`}
      aria-label={laneName(id)}
      {...dnd.zone(id)}
    >
      {drag && dnd.over === id && <p className={`tm-dztip${self ? ' self' : ''}`}>{tip}</p>}
      <div className="tm-lh">
        {isFa ? (
          <><h3 className="tm-lname">{laneName(id)}</h3><span className="tm-badge">FA</span></>
        ) : (
          <label className="tm-lsel">
            <span className="tm-lname"><TeamLabel id={id} name={laneName(id)} /></span>
            <span className="tm-lcaret" aria-hidden="true">▾</span>
            <select aria-label={`Team: ${laneName(id)}`} value={String(id)} onChange={e => { setDeal(d => swapTeam(d, id, Number(e.target.value))); setPick(null) }}>
              {teamOptions.map(t => <option key={t.team_id} value={t.team_id}>{fantasyTeamOptionLabel(t.team_name, isMyTeam(t.team_id))}</option>)}
            </select>
          </label>
        )}
        <span className="tm-lsize">{isFa ? `${pool.length} in the pool` : `${rosterSize} → ${rosterSize + change} players`}</span>
        <button
          type="button"
          className="tm-x"
          aria-label={isFa ? 'Take free agents out of the deal' : `Take ${laneName(id)} out of the deal`}
          onClick={() => { setDeal(d => (isFa ? removeFreeAgents(d) : removeTeam(d, id))); setPick(null) }}
        >
          ×
        </button>
      </div>
      {!isFa && <RankStrip teamId={id} />}
      <p className="tm-lab">{isFa ? 'Picked up' : 'Sends'}</p>
      <div>{sends.map(m => row(m, 'send'))}</div>
      {!sends.length && <p className="tm-none">{isFa ? 'Nobody picked up yet.' : 'Nobody yet.'}</p>}
      <div className={`tm-gsearch tm-lfwrap${open ? ' on' : ''}`}>
        <label className="tm-lfind">
          <span className="tm-lfp" aria-hidden="true">+</span>
          <input
            type="search"
            aria-label={placeholder}
            placeholder={placeholder}
            value={open ? pick!.q : ''}
            onClick={() => { if (!open) setPick({ at: id, q: '' }) }}
            onFocus={() => { if (!open) setPick({ at: id, q: '' }) }}
            onChange={e => setPick({ ...(open ? pick! : { at: id }), q: e.target.value })}
            onKeyDown={e => { if (e.key === 'Escape') setPick(null) }}
          />
          <span className="tm-lfc" aria-hidden="true">▾</span>
        </label>
        {open && (
          <FindDropdown
            hint={hint}
            rows={matches.slice(0, limit).map(s => <FindRow key={s.key} s={s} showOwner={false} tiles onToggle={() => toggle(s.key, ownerLane(s.player))} />)}
            more={matches.length > limit ? `${matches.length - limit} more: type a name` : ''}
            empty={pick!.q.trim() ? 'No player by that name.' : 'No players here.'}
            onClose={() => setPick(null)}
          />
        )}
      </div>
      <p className="tm-lab glab">{isFa ? 'Waivers get' : 'Gets'}</p>
      <div>{gets.map(m => row(m, 'get'))}</div>
      {!gets.length && <p className="tm-none">{isFa ? 'Nobody dropped.' : 'Nobody yet.'}</p>}
      {change !== 0 && (
        <div className="tm-foot">
          {change > 0 && (
            <button type="button" className="tm-note over" onClick={() => setPick({ at: id, q: '', drop: true })}>
              {change} over · Choose a drop
            </button>
          )}
          {change < 0 && (
            <button type="button" className="tm-note short" onClick={() => { setDeal(d => ({ ...addFreeAgents(d), faFor: id })); setPick({ at: FA, q: '', dest: id }) }}>
              {-change} open · Pick up for {laneName(id)}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
