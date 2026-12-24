import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { FA, dealSummary, destinations, dropOn, ownerLane, removeMove, setDestination, type LaneId, type Move } from './dealModel'
import { destinationText, infoLine } from './analysis'
import { playedInPeriod } from './scoreTrade'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import { fantasyTeamOptionLabel } from '../../myTeam/display'
import { useTM } from './context'
import { useDealBoard, useDealLane, type Pick } from './board'
import { FindDropdown, FindRow, RankStrip, SearchIcon, StatTiles, TeamLabel } from './shared'
import { orderDestinations } from './helpers'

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
  const { deal, lanes, pick, setPick, close, toggle, empty, slot, slotLabel, slotAria, partnerOptions, onPartner, searchOpen, matches } = useDealBoard()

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
          <p className="tm-slotk">{slotLabel}</p>
          <select className="tm-tsel" aria-label={slotAria} value="" onChange={e => onPartner(e.target.value)}>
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
  const lane = useDealLane(id, pick, setPick)
  const { deal, setDeal, laneName, playerOf, scoredOf, myTeamId, isMyTeam, isFa, open, sends, change, rosterSize } = lane
  const gets = deal.moves.filter(m => m.to === id && m.to != null)
  const drag = dnd.drag
  const self = drag != null && drag.owner === id
  const tip = !drag ? '' : self ? 'Drop: he leaves the deal' : isFa ? 'Drop: dropped to waivers' : `Drop: ${laneName(id)}${drag.owner === FA ? ' picks him up' : ' gets him'}`

  const row = (m: Move, kind: 'send' | 'get') => {
    const player = playerOf(m.key)
    if (!player) return null
    const options = orderDestinations(destinations(deal, m.from), myTeamId)
    const scored = scoredOf(m.key)
    const rank = scored && playedInPeriod(player) ? (lane.data.rankOf(player) ?? (scored.rank > 0 ? scored.rank : null)) : null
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
            <select aria-label={`Team: ${laneName(id)}`} value={String(id)} onChange={e => lane.setTeam(Number(e.target.value))}>
              {lane.teamOptions.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
        )}
        <span className="tm-lsize">{isFa ? `${lane.poolSize} in the pool` : `${rosterSize} → ${rosterSize + change} players`}</span>
        <button
          type="button"
          className="tm-x"
          aria-label={lane.removeLabel}
          onClick={lane.remove}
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
          <input {...lane.search} />
          <span className="tm-lfc" aria-hidden="true">▾</span>
        </label>
        {open && (
          <FindDropdown
            hint={lane.hint}
            rows={lane.matches.map(s => <FindRow key={s.key} s={s} showOwner={false} tiles onToggle={() => toggle(s.key, ownerLane(s.player))} />)}
            more={lane.more}
            empty={lane.noMatch}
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
            <button type="button" className="tm-note over" onClick={lane.chooseDrop}>
              {change} over · Choose a drop
            </button>
          )}
          {change < 0 && (
            <button type="button" className="tm-note short" onClick={lane.fillSpot}>
              {-change} open · Pick up for {laneName(id)}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
