import { type ReactNode } from 'react'
import { FA, dealSummary, destinations, ownerLane, removeMove, setDestination, activeMoves, type LaneId, type Move } from './dealModel'
import { infoLine } from './analysis'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import { fantasyTeamOptionLabel } from '../../myTeam/display'
import { useTM } from './context'
import { useDealBoard, useDealLane, type Pick } from './board'
import { FindDropdown, FindRow, RankStrip, SearchIcon, StatTiles, TeamLabel } from './shared'
import { orderDestinations } from './helpers'

/** Phone: one column, a search, each team card with its own "Add players … sends" list. */
export function PhoneBoard({ toolbar, analysis, share }: { toolbar: ReactNode; analysis: ReactNode; share?: ReactNode }) {
  const { clear } = useTM()
  const { deal, lanes, pick, setPick, close, toggle, empty, slot, slotLabel, slotAria, partnerOptions, onPartner, searchOpen, matches } = useDealBoard()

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
            <p className="tm-ptkh">{slotLabel}</p>
            <label className="mr-select mr-native-select tm-tpick">
              <span className="mr-select-label">Choose a team...</span>
              <span className="mr-caret" aria-hidden="true">▾</span>
              <select aria-label={slotAria} value="" onChange={e => onPartner(e.target.value)}>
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
  pick: Pick
  setPick: (p: Pick) => void
  toggle: (key: string, owner: LaneId) => void
}) {
  const lane = useDealLane(id, pick, setPick)
  const { deal, setDeal, laneName, playerOf, scoredOf, myTeamId, isMyTeam, isFa, open, sends, change, rosterSize } = lane
  const gets = activeMoves(deal).filter(m => m.to === id).flatMap(m => { const p = playerOf(m.key); return p ? [`${p.player_name}${m.from === FA ? ' (FA)' : ''}`] : [] })

  const row = (m: Move) => {
    const player = playerOf(m.key)
    if (!player) return null
    const options = orderDestinations(destinations(deal, m.from), myTeamId)
    const label = m.to == null ? 'Waiting' : `→ ${m.to === FA ? 'Waivers' : laneName(m.to)}`
    return (
      <div key={m.key} className="tm-mv">
        <PlayerHeadshot playerId={player.player_id} size={28} />
        <span className="tm-who2">
          <b>{player.player_name}</b>
          <i>{infoLine(player)}</i>
        </span>
        <button type="button" className="tm-x" aria-label={`Take ${player.player_name} out of the deal`} onClick={() => setDeal(d => removeMove(d, m.key))}>×</button>
        {/* Full-width lines under the player: his stat tiles, then where he goes. */}
        {scoredOf(m.key) && <StatTiles s={scoredOf(m.key)!} compact className="tm-pmvtiles" />}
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
            <select aria-label="Team" value={String(id)} onChange={e => lane.setTeam(Number(e.target.value))}>
              {lane.teamOptions.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
        )}
        <span className="tm-cnt">{isFa ? `${lane.poolSize} in pool` : `${rosterSize} → ${rosterSize + change}`}</span>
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
      <div className="tm-mvs">{sends.map(row)}</div>
      <div className={`tm-fwrap${open ? ' on' : ''}`}>
        <label className="tm-lfind">
          <span className="lfp" aria-hidden="true" style={{ fontSize: 18, fontWeight: 600, lineHeight: 1 }}>+</span>
          <input {...lane.search} />
          <span aria-hidden="true" style={{ fontSize: 11, color: 'var(--mr-muted)' }}>▾</span>
        </label>
        {open && (
          <FindDropdown
            hint={lane.hint}
            rows={lane.matches.map(s => <FindRow key={s.key} s={s} showOwner={false} onToggle={() => toggle(s.key, ownerLane(s.player))} />)}
            more={lane.more}
            empty={lane.noMatch}
            onClose={() => setPick(null)}
          />
        )}
      </div>
      <div className="tm-gets">
        <span>{isFa ? 'Waivers get' : 'Gets'}</span>
        <b>{gets.length ? gets.join(', ') : isFa ? 'nobody' : 'nobody yet'}</b>
        {change > 0 && <button type="button" className="tm-note over" onClick={lane.chooseDrop}>{change} over · Drop</button>}
        {change < 0 && (
          <button type="button" className="tm-note short" onClick={lane.fillSpot}>
            {-change} open · Pick up for {laneName(id)}
          </button>
        )}
      </div>
    </div>
  )
}
