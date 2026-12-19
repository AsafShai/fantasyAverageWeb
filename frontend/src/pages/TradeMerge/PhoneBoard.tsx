import { useState, type ReactNode } from 'react'
import {
  FA, addFreeAgents, addTeam, dealSummary, defaultDestination, destinations, faShown, ownerLane, removeFreeAgents, removeMove,
  removeTeam, rosterChange, setDestination, swapTeam, tick, activeMoves, type LaneId, type Move, type PickContext,
} from './dealModel'
import { statLine } from './analysis'
import { playedInPeriod } from './scoreTrade'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import { useMyTeam } from '../../context/MyTeamContext'
import { fantasyTeamOptionLabel, leadWithMyTeam } from '../../myTeam/display'
import { useTM } from './context'
import { FindDropdown, FindRow, RankStrip, SearchIcon, TeamLabel } from './shared'
import { matchPlayers, orderDestinations, useLanes } from './helpers'

/** Phone: one column, a search, each team card with its own "Add players … sends" list. */
export function PhoneBoard({ toolbar, analysis, share }: { toolbar: ReactNode; analysis: ReactNode; share?: ReactNode }) {
  const { data, deal, setDeal, clear } = useTM()
  const { myTeamId, isMyTeam } = useMyTeam()
  const lanes = useLanes()
  // One inline list open at a time: the search ('ALL'), a team's list, or the free agents.
  const [pick, setPick] = useState<(PickContext & { q: string }) | null>(null)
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
  // Keep the sheet open so several players can be ticked; Done closes it.
  const toggle = (key: string, owner: LaneId) => { setDeal(d => tick(d, key, owner, { phone: true, pick })) }
  const searchOpen = pick?.at === 'ALL' && pick.q.trim().length > 0
  const matches = searchOpen ? matchPlayers(data.scored, pick!.q, data.totalZ) : []

  return (
    <div className="tm-ph">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <h1 className="mr-h1">Trade Analyzer</h1>
        <p className="mr-meta" style={{ fontSize: 13, lineHeight: 1.35 }}>Any deal: two teams, three or more, or a free-agent pick-up. See the categories each roster wins and loses.</p>
      </div>
      {toolbar}
      <section className="mr-card" aria-label="The deal">
        <div className="mr-card-head">
          <h2 className="mr-h2">The deal</h2>
          <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {share}
            {(!empty || deal.moves.length > 0) && <button type="button" className="mr-link" onClick={clear}>Clear</button>}
          </span>
        </div>
        <div className={`tm-fwrap${pick?.at === 'ALL' ? ' on' : ''}`}>
          <label className="tm-findbox">
            <SearchIcon size={18} />
            <input
              type="search"
              aria-label="Search any player in the league to add"
              placeholder="Search any player to add"
              value={pick?.at === 'ALL' ? pick.q : ''}
              onChange={e => (e.target.value.trim() ? setPick({ at: 'ALL', q: e.target.value }) : close())}
              onKeyDown={e => { if (e.key === 'Escape') close() }}
            />
            {searchOpen && <button type="button" className="tm-fx" aria-label="Clear the search" onClick={close}>×</button>}
          </label>
          {searchOpen && (
            <FindDropdown
              rows={matches.slice(0, 8).map(s => <FindRow key={s.key} s={s} showOwner onToggle={() => toggle(s.key, ownerLane(s.player))} />)}
              more={matches.length > 8 ? `${matches.length - 8} more: type a name` : ''}
              empty="No player by that name."
              onClose={close}
            />
          )}
        </div>
        {lanes.map(id => <PhoneLane key={id} id={id} pick={pick} setPick={setPick} toggle={toggle} />)}
        {slot && (
          <div className={`tm-team pend${empty ? ' first' : ''}`}>
            <p className="tm-ptkh">{!deal.teams.length ? (faIn ? 'Who picks them up?' : 'Team') : 'Trade with'}</p>
            <label className="mr-select mr-native-select tm-tpick">
              <span className="mr-select-label">Choose a team...</span>
              <span className="mr-caret" aria-hidden="true">▾</span>
              <select aria-label={!deal.teams.length ? 'Choose a team' : 'Trade with'} value="" onChange={e => onPartner(e.target.value)}>
                <option value="">Choose a team...</option>
                {partnerOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          </div>
        )}
        {!slot && partnerOptions.length > 0 && (
          <label className="tm-add">
            <span>+ Add a team or free agents</span>
            <select aria-label="Add a team or free agents to the deal" value="" onChange={e => onPartner(e.target.value)}>
              <option value="">Choose a team...</option>
              {partnerOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        )}
        {activeMoves(deal).length > 0 && <p className="mr-meta">{dealSummary(deal)}</p>}
        {pick && <div className="tm-fcatch" aria-hidden="true" onClick={close} />}
      </section>
      {analysis}
    </div>
  )
}

function PhoneLane({ id, pick, setPick, toggle }: {
  id: LaneId
  pick: (PickContext & { q: string }) | null
  setPick: (p: (PickContext & { q: string }) | null) => void
  toggle: (key: string, owner: LaneId) => void
}) {
  const { data, deal, setDeal, laneName, playerOf } = useTM()
  const { myTeamId, isMyTeam } = useMyTeam()
  const isFa = id === FA
  const open = pick?.at === id
  const sends = deal.moves.filter(m => m.from === id)
  const gets = activeMoves(deal).filter(m => m.to === id).flatMap(m => { const p = playerOf(m.key); return p ? [`${p.player_name}${m.from === FA ? ' (FA)' : ''}`] : [] })
  const change = isFa ? 0 : rosterChange(deal, id)
  const rosterSize = isFa ? 0 : data.scored.filter(s => s.player.status === 'ONTEAM' && s.player.team_id === id).length
  const pool = data.scored.filter(s => ownerLane(s.player) === id)
  const matches = open ? matchPlayers(pool, pick!.q, data.totalZ) : []
  const limit = isFa ? 10 : 20
  const placeholder = open && pick?.drop ? 'Pick who to drop...' : isFa ? 'Add free agents...' : 'Add players to send...'
  let hint: string
  if (isFa) {
    const by = defaultDestination(deal.teams, FA, pick?.dest)
    hint = by != null ? `Picked up by ${laneName(by)}.${deal.teams.length > 1 ? ' You can change it on the player.' : ''}` : 'They wait until a team joins to pick them up.'
  } else {
    const to = defaultDestination(deal.teams, id)
    hint = pick?.drop ? `Pick who ${laneName(id)} drops to waivers.`
      : to != null ? `They go to ${laneName(to)}.${deal.teams.length > 2 ? ' You can change it on the player.' : ''}` : 'They wait until another team joins.'
  }
  const teamOptions = leadWithMyTeam(data.teams.filter(t => t.team_id === id || !deal.teams.includes(t.team_id)), myTeamId)

  const row = (m: Move) => {
    const player = playerOf(m.key)
    if (!player) return null
    const options = orderDestinations(destinations(deal, m.from), myTeamId)
    const label = m.to == null ? 'Waiting' : `→ ${m.to === FA ? 'Waivers' : laneName(m.to)}`
    return (
      <div key={m.key} className="tm-mv">
        <PlayerHeadshot playerId={player.player_id} size={28} />
        {/* The destination sits under the stat line, so a long team name never squeezes the player. */}
        <span className="tm-who2">
          <b>{player.player_name}</b>
          <i>{statLine(player)}{playedInPeriod(player) ? '' : ' · 0 GP'}</i>
          <span className="tm-pdestrow">
            {m.to != null && options.length > 1 ? (
              <label className={`tm-pdest${m.to === FA ? ' drop' : ''}`}>
                <span>{label}</span>
                <select
                  aria-label={m.from === FA ? `Who picks up ${player.player_name}` : `Where ${player.player_name} goes`}
                  value={String(m.to)}
                  onChange={e => setDeal(d => setDestination(d, m.key, Number(e.target.value)))}
                >
                  {options.map(t => <option key={t} value={t}>{t === FA ? 'Waivers (drop)' : fantasyTeamOptionLabel(laneName(t), isMyTeam(t))}</option>)}
                </select>
              </label>
            ) : <span className="tm-dtag">{label}</span>}
          </span>
        </span>
        <button type="button" className="tm-x" aria-label={`Take ${player.player_name} out of the deal`} onClick={() => setDeal(d => removeMove(d, m.key))}>×</button>
      </div>
    )
  }

  return (
    <div className="tm-team">
      <div className="tm-th">
        {isFa ? (
          <><span className="tm-tname">Free agents</span><span className="tm-fatag">FA</span></>
        ) : (
          <label className="mr-select mr-native-select">
            <span className="mr-select-label"><TeamLabel id={id} name={laneName(id)} /></span>
            <span className="mr-caret" aria-hidden="true">▾</span>
            <select aria-label="Team" value={String(id)} onChange={e => setDeal(d => swapTeam(d, id, Number(e.target.value)))}>
              {teamOptions.map(t => <option key={t.team_id} value={t.team_id}>{fantasyTeamOptionLabel(t.team_name, isMyTeam(t.team_id))}</option>)}
            </select>
          </label>
        )}
        <span className="tm-cnt">{isFa ? `${pool.length} in pool` : `${rosterSize} → ${rosterSize + change}`}</span>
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
      <div className="tm-mvs">{sends.map(row)}</div>
      <div className={`tm-fwrap${open ? ' on' : ''}`}>
        <label className="tm-lfind">
          <span className="lfp" aria-hidden="true" style={{ fontSize: 18, fontWeight: 600, lineHeight: 1 }}>+</span>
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
          <span aria-hidden="true" style={{ fontSize: 11, color: 'var(--mr-muted)' }}>▾</span>
        </label>
        {open && (
          <FindDropdown
            hint={hint}
            rows={matches.slice(0, limit).map(s => <FindRow key={s.key} s={s} showOwner={false} onToggle={() => toggle(s.key, ownerLane(s.player))} />)}
            more={matches.length > limit ? `${matches.length - limit} more: type a name` : ''}
            empty={pick!.q.trim() ? 'No player by that name.' : 'No players here.'}
            onClose={() => setPick(null)}
          />
        )}
      </div>
      <div className="tm-gets">
        <span>{isFa ? 'Waivers get' : 'Gets'}</span>
        <b>{gets.length ? gets.join(', ') : isFa ? 'nobody' : 'nobody yet'}</b>
        {change > 0 && <button type="button" className="tm-note over" onClick={() => setPick({ at: id, q: '', drop: true })}>{change} over · Drop</button>}
        {change < 0 && (
          <button type="button" className="tm-note short" onClick={() => { setDeal(d => ({ ...addFreeAgents(d), faFor: id })); setPick({ at: FA, q: '', dest: id }) }}>
            {-change} open · Pick up for {laneName(id)}
          </button>
        )}
      </div>
    </div>
  )
}
