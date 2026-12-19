import { useRef, useState, type DragEvent } from 'react'
import { CATEGORY_LABELS } from '../../utils/playerRankings'
import type { ScoredPlayer } from '../../components/rosterLab/rosterMath'
import {
  FA, dealDropTarget, dealSummary, defaultDestination, destinations, dropOn, faShown, moveOf, ownerLane, removeFreeAgents,
  removeMove, removeTeam, rosterChange, setDestination, setPool, sideDestination, tick, type DropZone, type LaneId, type Move, type PoolSide,
} from './dealModel'
import { destinationText, perGameText, pickerLine, signedZ, statLine } from './analysis'
import { playedInPeriod } from './scoreTrade'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import { useMyTeam } from '../../context/MyTeamContext'
import { fantasyTeamOptionLabel, leadWithMyTeam } from '../../myTeam/display'
import { useTM } from './context'
import { FindDropdown, FindRow, RankStrip, SearchIcon, TeamLabel } from './shared'
import { matchPlayers, orderDestinations, useLanes } from './helpers'

const GripIcon = () => (
  <svg className="tm-grip" width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true">
    <circle cx="3.5" cy="3.5" r="1.4" /><circle cx="8.5" cy="3.5" r="1.4" /><circle cx="3.5" cy="8" r="1.4" />
    <circle cx="8.5" cy="8" r="1.4" /><circle cx="3.5" cy="12.5" r="1.4" /><circle cx="8.5" cy="12.5" r="1.4" />
  </svg>
)

interface DragState {
  key: string
  owner: LaneId
}

/** Desktop: a team list on each side, the deal in the middle, the tabs under it. */
export function DesktopBoard({ analysis }: { analysis: React.ReactNode }) {
  const { deal, setDeal } = useTM()
  const [drag, setDrag] = useState<DragState | null>(null)
  const [over, setOver] = useState<DropZone | null>(null)
  // The state fades the row once the browser has its drag image; the ref is what drops read, at once.
  const dragRef = useRef<DragState | null>(null)

  const dnd = {
    drag,
    over,
    start: (s: ScoredPlayer | { key: string; owner: LaneId }, e: DragEvent) => {
      const state = 'player' in s ? { key: s.key, owner: ownerLane(s.player) } : s
      try { e.dataTransfer.setData('text/plain', state.key); e.dataTransfer.effectAllowed = 'move' } catch { /* no data transfer */ }
      // After the browser has taken its drag image, so the row it shows is not faded.
      dragRef.current = state
      setTimeout(() => { if (dragRef.current === state) setDrag(state) }, 0)
    },
    end: () => { dragRef.current = null; setDrag(null); setOver(null) },
    zone: (zone: DropZone) => ({
      onDragOver: (e: DragEvent) => {
        const drag = dragRef.current
        if (!drag) return
        const inDeal = !!moveOf(deal, drag.key)
        if (zone === 'pool' && !inDeal) return
        e.stopPropagation()
        // His own card when he is not in the deal: show it, but nothing happens on drop.
        if (zone === drag.owner && !inDeal) { if (over !== zone) setOver(zone); return }
        e.preventDefault()
        try { e.dataTransfer.dropEffect = 'move' } catch { /* no data transfer */ }
        if (over !== zone) setOver(zone)
      },
      onDragLeave: (e: DragEvent) => {
        const to = e.relatedTarget as Node | null
        if (to && (e.currentTarget as Node).contains(to)) return
        if (over === zone) setOver(null)
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        const current = dragRef.current
        dragRef.current = null
        setDrag(null)
        setOver(null)
        if (current) setDeal(d => dropOn(d, zone, current.key, current.owner))
      },
    }),
  }

  return (
    <div className="tm-cols3">
      <SideList side="L" dnd={dnd} />
      <div className="tm-mid">
        <DealCard dnd={dnd} />
        {analysis}
      </div>
      <SideList side="R" dnd={dnd} />
    </div>
  )
}

type Dnd = {
  drag: DragState | null
  over: DropZone | null
  start: (s: ScoredPlayer | DragState, e: DragEvent) => void
  end: () => void
  zone: (zone: DropZone) => {
    onDragOver: (e: DragEvent) => void
    onDragLeave: (e: DragEvent) => void
    onDrop: (e: DragEvent) => void
  }
}

/** One side list: "Choose a team..." and that team's roster, or the free agents. */
function SideList({ side, dnd }: { side: PoolSide; dnd: Dnd }) {
  const { data, deal, setDeal, laneName, weights } = useTM()
  const { myTeamId, isMyTeam } = useMyTeam()
  const [faQuery, setFaQuery] = useState('')
  const value = side === 'L' ? deal.poolL : deal.poolR
  const otherValue = side === 'L' ? deal.poolR : deal.poolL
  const label = side === 'L' ? 'Team on the left' : 'Team on the right'
  const dragging = dnd.drag != null && !!moveOf(deal, dnd.drag.key)
  const byZ = (a: ScoredPlayer, b: ScoredPlayer) => (a.rank === 0 ? 1 : 0) - (b.rank === 0 ? 1 : 0) || data.totalZ(b) - data.totalZ(a)

  let rows: ScoredPlayer[] = []
  let head = ''
  let hint = ''
  let more = ''
  if (value === FA) {
    const pool = data.scored.filter(s => ownerLane(s.player) === FA)
    const picked = pool.filter(s => moveOf(deal, s.key))
    const rest = matchPlayers(pool.filter(s => !moveOf(deal, s.key)), faQuery, data.totalZ)
    rows = [...picked, ...rest.slice(0, 15)]
    head = picked.length ? `${picked.length} picked up · best by Z` : 'Best by Z'
    const by = defaultDestination(deal.teams, FA, deal.faFor ?? sideDestination(deal, FA, false))
    hint = by != null
      ? `Tick a free agent, and ${laneName(by)} picks him up. Or drag him onto a team in the deal.`
      : 'Tick free agents, or drag them into the deal; they wait until a team joins.'
    more = rest.length > 15 ? `${rest.length - 15} more: type a name` : ''
  } else if (value != null) {
    rows = data.scored.filter(s => s.player.status === 'ONTEAM' && s.player.team_id === value).sort(byZ)
    const picked = rows.filter(s => moveOf(deal, s.key))
    head = picked.length ? `${picked.length} of ${rows.length} in the deal` : `${rows.length} players`
    const sd = sideDestination(deal, value, false)
    const to = sd === FA ? null : (sd ?? defaultDestination(deal.teams, value))
    hint = deal.dropAt === value ? ''
      : to != null ? `Tick a player to send him to ${laneName(to)}, or drag him onto a team in the deal.`
        : faShown(deal) ? 'Tick a player to drop him to waivers.'
          : 'Tick players, or drag them into the deal; they wait until another team joins.'
  }

  return (
    <aside
      className={`tm-card tm-pool${dragging ? ' dzout' : ''}${dragging && dnd.over === 'pool' ? ' dzover' : ''}`}
      aria-label={side === 'L' ? 'Left list' : 'Right list'}
      {...dnd.zone('pool')}
    >
      {dragging && <p className="tm-dzouttip">Drop here to take him out of the deal</p>}
      <select
        className="tm-tsel"
        aria-label={label}
        value={value == null ? '' : String(value)}
        onChange={e => { const v = e.target.value; setDeal(d => setPool(d, side, v === '' ? null : Number(v))) }}
      >
        <option value="">Choose a team...</option>
        {leadWithMyTeam(data.teams.filter(t => t.team_id !== otherValue), myTeamId).map(t => <option key={t.team_id} value={t.team_id}>{fantasyTeamOptionLabel(t.team_name, isMyTeam(t.team_id))}</option>)}
        {otherValue !== FA && <option value={FA}>Free agents</option>}
      </select>
      {value == null && <p className="tm-pempty">{side === 'L' ? 'Choose a team to see its players.' : 'Choose another team, or free agents.'}</p>}
      {value != null && (
        <>
          <div className="tm-rhead"><b className="tm-rht">{head}</b></div>
          {deal.dropAt === value && (
            <div className="tm-rdrop">
              <p>Tick who {laneName(value)} drops to waivers. This list is {laneName(value)}'s roster.</p>
              <button type="button" onClick={() => setDeal(d => ({ ...d, dropAt: null }))}>Cancel</button>
            </div>
          )}
          {value === FA && deal.faFor != null && (
            <div className="tm-rdrop">
              <p>Picking up for {laneName(deal.faFor)}.</p>
              <button type="button" onClick={() => setDeal(d => ({ ...d, faFor: null }))}>Done</button>
            </div>
          )}
          {value === FA && (
            <label className="tm-rfa">
              <SearchIcon size={14} />
              <input type="search" aria-label="Find a free agent" placeholder="Find a free agent" value={faQuery} onChange={e => setFaQuery(e.target.value)} />
            </label>
          )}
          {hint && <p className="tm-rhint">{hint}</p>}
          <ul className="tm-rlist">
            {rows.map(s => {
              const m = moveOf(deal, s.key)
              const on = !!m
              const drop = !on && deal.dropAt === value
              const idle = !playedInPeriod(s.player)
              const z = data.totalZ(s)
              const rank = idle ? null : data.rankOf(s.player)
              return (
                <li
                  key={s.key}
                  className={`tm-rr${on ? (m!.to === FA ? ' drop' : ' on') : ''}${idle ? ' idle' : ''}${dnd.drag?.key === s.key ? ' dragging' : ''}`}
                  draggable
                  onDragStart={e => dnd.start(s, e)}
                  onDragEnd={dnd.end}
                >
                  <div className="tm-rr1">
                    <button
                      type="button"
                      className={`tm-rpick${drop ? ' dropk' : ''}`}
                      role="checkbox"
                      aria-checked={on}
                      aria-label={on ? `Take ${s.player.player_name} out of the deal` : drop ? `Drop ${s.player.player_name} to waivers` : `${value === FA ? 'Pick up' : 'Send'} ${s.player.player_name}`}
                      onClick={() => setDeal(d => tick(d, s.key, ownerLane(s.player), { phone: false }))}
                    >
                      <b className="tm-box" aria-hidden="true">✓</b>
                      <PlayerHeadshot playerId={s.player.player_id} size={30} />
                      <div className="tm-rrn">
                        <div className="tm-rrt">
                          <b className="tm-rrname">{s.player.player_name}</b>
                          {s.player.injured && <em className="tm-rtag">Injured</em>}
                          {idle && <em className="tm-rtag idle">0 GP</em>}
                        </div>
                        <p className="tm-rrsub">{pickerLine(s.player, rank)}</p>
                        {on && <p className="tm-rrsub tm-rrdest">{destinationText(m!.to, laneName)}</p>}
                      </div>
                    </button>
                    <GripIcon />
                  </div>
                  <div className="tm-rstats">
                    {data.categories.map(c => (
                      <div key={c} className={`tm-psc${(weights[c] ?? 1) === 0 ? ' off' : ''}`}>
                        <i className="tm-psl">{CATEGORY_LABELS[c] ?? c}</i>
                        <b className="tm-psv">{perGameText(s.player, c)}</b>
                      </div>
                    ))}
                    <div className={`tm-psc ${z >= 0 ? 'up' : 'down'}`}>
                      <i className="tm-psl">Z</i>
                      <b className="tm-psv">{idle ? '–' : signedZ(z)}</b>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
          {more && <p className="tm-rnone">{more}</p>}
        </>
      )}
    </aside>
  )
}

/** "The deal": a search for any player, then one card per team (and Free agents). */
function DealCard({ dnd }: { dnd: Dnd }) {
  const { data, deal, setDeal, laneName } = useTM()
  const lanes = useLanes()
  const [query, setQuery] = useState('')
  const open = query.trim().length > 0
  const empty = !deal.teams.length && !faShown(deal)
  const dragging = dnd.drag != null
  const dragIn = dragging && !!moveOf(deal, dnd.drag!.key)
  const dealTo = dnd.drag && !dragIn ? dealDropTarget(deal, dnd.drag.owner) : null
  const dealTip = !dnd.drag ? ''
    : dragIn ? 'Drop on a team to change where he goes'
      : dnd.over === 'deal'
        ? dealTo == null ? 'Drop: he waits for another team'
          : dealTo === FA ? 'Drop: dropped to waivers'
            : `Drop: ${laneName(dealTo)}${dnd.drag.owner === FA ? ' picks him up' : ' gets him'}`
        : 'Drop on a team to send him there'
  const matches = open ? matchPlayers(data.scored, query, data.totalZ) : []
  const shown = matches.slice(0, 8)

  return (
    <section
      className={`tm-card${dragging ? ' dz' : ''}${dnd.over === 'deal' ? ' dzover' : ''}`}
      aria-label="The deal"
      {...dnd.zone('deal')}
    >
      <div className="tm-ch">
        <h2 className="tm-h2">The deal</h2>
        {dragging ? <span className="tm-meta dz">{dealTip}</span> : <span className="tm-meta">{empty ? 'Nothing picked yet' : dealSummary(deal)}</span>}
      </div>
      <div className={`tm-gsearch${open ? ' on' : ''}`}>
        <label className="tm-findbox">
          <SearchIcon />
          <input
            type="search"
            aria-label="Search any player in the league to add"
            placeholder="Search any player in the league to add"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') setQuery('') }}
          />
          {open && <button type="button" className="tm-fx" aria-label="Clear the search" onClick={() => setQuery('')}>×</button>}
        </label>
        {open && (
          <FindDropdown
            rows={shown.map(s => <FindRow key={s.key} s={s} showOwner onToggle={() => { setDeal(d => tick(d, s.key, ownerLane(s.player), { phone: false })); setQuery('') }} />)}
            more={matches.length > 8 ? `${matches.length - 8} more: type a name` : ''}
            empty="No player by that name."
            onClose={() => setQuery('')}
          />
        )}
      </div>
      {open && <div className="tm-fcatch" aria-hidden="true" onClick={() => setQuery('')} />}
      {deal.faFor != null && <FaPickup />}
      {empty && <p className="tm-dempty">{dragging ? 'Drop him here to start the deal.' : 'Choose a team on either side and tick or drag its players here, or search any player.'}</p>}
      {lanes.length > 0 && (
        <div className="tm-lanes">
          {lanes.map(id => <Lane key={id} id={id} dnd={dnd} />)}
        </div>
      )}
    </section>
  )
}

/** Free-agent search that stays on the deal, so picking up does not replace the other team's roster. */
function FaPickup() {
  const { data, deal, setDeal, laneName } = useTM()
  const [q, setQ] = useState('')
  const pool = data.scored.filter(s => ownerLane(s.player) === FA && !moveOf(deal, s.key))
  const rows = matchPlayers(pool, q, data.totalZ).slice(0, 8)
  return (
    <div className="tm-fapick">
      <p className="tm-rhint">Picking up for {laneName(deal.faFor!)}. Tick a free agent; the other team's roster stays on its side.</p>
      <label className="tm-rfa">
        <SearchIcon size={14} />
        <input type="search" aria-label="Find a free agent to pick up" placeholder="Find a free agent" value={q} onChange={e => setQ(e.target.value)} />
      </label>
      <ul className="tm-ckl">
        {rows.map(s => (
          <FindRow key={s.key} s={s} showOwner={false} onToggle={() => setDeal(d => tick(d, s.key, FA, { phone: false }))} />
        ))}
      </ul>
      <button type="button" className="tm-link" onClick={() => setDeal(d => ({ ...d, faFor: null }))}>Done picking up</button>
    </div>
  )
}

/** One team's card in the deal (or the Free agents card): ranks, Sends, Gets, over-full and open-spot notes. */
function Lane({ id, dnd }: { id: LaneId; dnd: Dnd }) {
  const { data, deal, setDeal, laneName, playerOf } = useTM()
  const { myTeamId, isMyTeam } = useMyTeam()
  const isFa = id === FA
  const sends = deal.moves.filter(m => m.from === id)
  const gets = deal.moves.filter(m => m.to === id && m.to != null)
  const change = isFa ? 0 : rosterChange(deal, id)
  const rosterSize = isFa ? 0 : data.scored.filter(s => s.player.status === 'ONTEAM' && s.player.team_id === id).length
  const pickingHere = !isFa && deal.faFor === id
  const faCount = data.scored.filter(s => ownerLane(s.player) === FA).length
  const inPool = deal.poolL === id || deal.poolR === id
  const drag = dnd.drag
  const self = drag != null && drag.owner === id
  const dragIn = drag != null && !!moveOf(deal, drag.key)
  const tip = !drag ? ''
    : self ? (dragIn ? `Drop: he stays with ${laneName(id)}` : drag.owner === FA ? 'He is already a free agent' : `He is already on ${laneName(id)}`)
      : isFa ? 'Drop: dropped to waivers' : `Drop: ${laneName(id)}${drag.owner === FA ? ' picks him up' : ' gets him'}`
  const showRoster = () => setDeal(d => setPool(d, d.poolR == null || d.poolL != null ? 'R' : 'L', id))

  const row = (m: Move, kind: 'send' | 'get') => {
    const player = playerOf(m.key)
    if (!player) return null
    const options = orderDestinations(destinations(deal, m.from), myTeamId)
    const owner = m.from
    const sub = `${statLine(player)}`
    return (
      <div
        key={`${kind}-${m.key}`}
        className={`tm-mv${drag?.key === m.key ? ' dragging' : ''}`}
        draggable
        onDragStart={e => dnd.start({ key: m.key, owner }, e)}
        onDragEnd={dnd.end}
      >
        <PlayerHeadshot playerId={player.player_id} size={32} />
        <span className="tm-who2"><b>{player.player_name}</b><span>{sub}</span></span>
        {kind === 'send' && (m.to != null && options.length > 1 ? (
          <select
            className={`tm-dest${m.to === FA ? ' drop' : ''}`}
            aria-label={m.from === FA ? `Who picks up ${player.player_name}` : `Where ${player.player_name} goes`}
            value={String(m.to)}
            onChange={e => setDeal(d => setDestination(d, m.key, Number(e.target.value)))}
          >
            {options.map(t => <option key={t} value={t}>{m.from === FA ? `Picked up by ${fantasyTeamOptionLabel(laneName(t), isMyTeam(t))}` : `→ ${t === FA ? 'Waivers' : fantasyTeamOptionLabel(laneName(t), isMyTeam(t))}`}</option>)}
          </select>
        ) : kind === 'send' && m.from === FA && m.to != null ? (
          <span className="tm-dtag">Picked up by {laneName(m.to)}</span>
        ) : (
          <span className="tm-dtag">{m.to == null ? (m.from === FA ? 'Waits for a team' : 'Waits for another team') : destinationText(m.to, laneName)}</span>
        ))}
        {kind === 'get' && <span className="tm-ftag" title={`From ${laneName(m.from)}`}>← {laneName(m.from)}</span>}
        <button type="button" className="tm-x" aria-label={`Take ${player.player_name} out of the deal`} onClick={() => setDeal(d => removeMove(d, m.key))}>×</button>
      </div>
    )
  }

  return (
    <section
      className={`tm-lane${drag ? ' dz' : ''}${dnd.over === id ? (self ? ' dzself' : ' dzover') : ''}`}
      aria-label={laneName(id)}
      {...dnd.zone(id)}
    >
      {drag && dnd.over === id && <p className={`tm-dztip${self ? ' self' : ''}`}>{tip}</p>}
      <div className="tm-lh">
        <h3 className="tm-lname">{isFa ? laneName(id) : <TeamLabel id={id} name={laneName(id)} />}</h3>
        {isFa && <span className="tm-badge">FA</span>}
        {!inPool && <button type="button" className="tm-lshow" onClick={showRoster}>{isFa ? 'Show the list' : 'Show the roster'}</button>}
        <span className="tm-lsize">{isFa ? `${faCount} in the pool` : `${rosterSize} → ${rosterSize + change} players`}</span>
        <button
          type="button"
          className="tm-x"
          aria-label={isFa ? 'Take free agents out of the deal' : `Take ${laneName(id)} out of the deal`}
          onClick={() => setDeal(d => (isFa ? removeFreeAgents(d) : removeTeam(d, id)))}
        >
          ×
        </button>
      </div>
      {!isFa && <RankStrip teamId={id} />}
      {pickingHere && <p className="tm-rhint">Picking up a free agent for {laneName(id)}. Search below or open Free agents.</p>}
      {deal.dropAt === id && <p className="tm-rhint">Choose a drop for {laneName(id)} from this team's roster list.</p>}
      <p className="tm-lab">{isFa ? 'Picked up' : 'Sends'}</p>
      <div>{sends.map(m => row(m, 'send'))}</div>
      {!sends.length && <p className="tm-none">{isFa ? 'Nobody picked up yet.' : 'Nobody yet.'}</p>}
      <p className="tm-lab glab">{isFa ? 'Waivers get' : 'Gets'}</p>
      <div>{gets.map(m => row(m, 'get'))}</div>
      {!gets.length && <p className="tm-none">{isFa ? 'Nobody dropped.' : 'Nobody yet.'}</p>}
      {(change > 0 || change < 0) && (
        <div className="tm-foot">
          {change > 0 && (
            <button type="button" className="tm-note over" onClick={() => setDeal(d => {
              const shown = d.poolL === id || d.poolR === id
              const side = d.poolL == null ? 'L' : d.poolR == null ? 'R' : (d.poolL === id ? 'L' : d.poolR === id ? 'R' : 'L')
              return { ...(shown ? d : setPool(d, side, id)), dropAt: id, faFor: null }
            })}>
              {change} over · Choose a drop
            </button>
          )}
          {change < 0 && (
            <button type="button" className="tm-note short" onClick={() => setDeal(d => ({ ...d, faIn: true, faFor: id }))}>
              {-change} open · Pick up a free agent
            </button>
          )}
        </div>
      )}
    </section>
  )
}

