import { useId, useMemo } from 'react'
import type { Player } from '../../types/api'
import { CATEGORY_LABELS, PERCENTAGE_CATEGORIES } from '../../utils/playerRankings'
import { TradeSelectedBoard, type TradeSelectedSide } from '../Trade/components/TradeSelectedBoard'
import { TradeVersusComparison } from '../Trade/components/TradeVersusComparison'
import { categoryOnlyColumns } from '../Trade/components/tradeComparisonColumns'
import { aggregatePlayerAverages, aggregatePlayerStats, extraCountingCategories } from '../Trade/utils/tradeCalculations'
import { CATEGORY_Z_NOTE, EVEN_Z_GAP, categoryTone, tradeSideCategoryZs } from '../Trade/utils/tradeCategoryZ'
import { MyTeamMark } from '../../components/MyTeamMark'
import { useMyTeam } from '../../context/MyTeamContext'
import { FA, activeMoves, faInDeal, removeMove } from './dealModel'
import { NO_COUNTS, avgZMove, infoLine, leagueRosterLimit, noGamesLabel, signedZ, teamImpact, toggleCount, type TeamImpact } from './analysis'
import { playedInPeriod } from './scoreTrade'
import { useTM, type Lens } from './context'
import { Caret, StatTiles } from './shared'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import { orderLaneIds, useLanes } from './helpers'
import '../Trade/trade-comparison.css'
import { Table, tabKeys, tabProps, tabPanelProps, radioKeys, radioProps } from '../../ui'

const LENSES: { value: Lens; label: string }[] = [
  { value: 'players', label: 'Players' },
  { value: 'compare', label: 'Side by side' },
  { value: 'roster', label: 'Roster impact' },
]

/** Under the deal: Players (default), Side by side, Roster impact. No result card above them. */
export function AnalysisTabs() {
  const { phone, deal, lens, setLens } = useTM()
  const tabsId = useId()
  const has = activeMoves(deal).length > 0
  if (!has) {
    const empty = (
      <>
        <b>Add players to the deal</b>
        <span>Their stats, a side-by-side comparison and each roster before and after the deal show here.</span>
      </>
    )
    return phone
      ? <section className="mr-card" aria-label="Trade analysis"><div className="tm-emptyc">{empty}</div></section>
      : <section className="tm-card" aria-label="Trade analysis"><div className="tm-empty">{empty}</div></section>
  }
  const tabs = phone ? (
    <div className="mr-seg" role="tablist" onKeyDown={tabKeys} aria-label="View">
      {LENSES.map(l => (
        <button key={l.value} type="button" {...tabProps(tabsId, l.value, lens === l.value)} className="mr-seg-btn" aria-checked={lens === l.value} onClick={() => setLens(l.value)}>{l.label}</button>
      ))}
    </div>
  ) : (
    <div className="tm-tabs" role="tablist" onKeyDown={tabKeys} aria-label="View">
      {LENSES.map(l => (
        <button key={l.value} type="button" {...tabProps(tabsId, l.value, lens === l.value)} className="tm-lt" onClick={() => setLens(l.value)}>{l.label}</button>
      ))}
    </div>
  )
  const view = lens === 'roster' ? <RosterImpact /> : lens === 'compare' ? <SideBySide /> : <PlayersView />
  if (phone) {
    return (
      <>
        {tabs}
        <section className="mr-card" {...tabPanelProps(tabsId, lens)}>{view}</section>
      </>
    )
  }
  return (
    <section className="tm-card" aria-label="Trade analysis">
      {tabs}
      <div className="tm-pane" {...tabPanelProps(tabsId, lens)}>{view}</div>
    </section>
  )
}

/** The team the Side by side and Roster impact views are about, and the tabs to switch it. */
function useFocusTeam() {
  const { deal, focus, setFocus, laneName, phone } = useTM()
  const { myTeamId } = useMyTeam()
  const teams = orderLaneIds(deal.teams, myTeamId)
  const id = focus != null && deal.teams.includes(focus) ? focus : teams[0] ?? null
  const label = (t: number) => <>{laneName(t)}<MyTeamMark teamId={t} /></>
  const tabs = deal.teams.length > 1 && (phone ? (
    <div className="mr-chips" role="group" aria-label="Team">
      {teams.map(t => <button key={t} type="button" className="mr-chip" aria-pressed={t === id} onClick={() => setFocus(t)}>{label(t)}</button>)}
    </div>
  ) : (
    <div className="tm-seg" role="radiogroup" aria-label="Team" onKeyDown={radioKeys}>
      {teams.map(t => <button key={t} type="button" {...radioProps(t === id)} className="tm-segb" onClick={() => setFocus(t)}>{label(t)}</button>)}
    </div>
  ))
  return { id, tabs }
}

function Seg<T extends string | boolean>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const { phone } = useTM()
  return (
    <div className={phone ? 'mr-seg' : 'tm-seg'} role="radiogroup" aria-label={label} onKeyDown={radioKeys}>
      {options.map(([v, text]) => (
        <button key={String(v)} type="button" {...radioProps(v === value)} className={phone ? 'mr-seg-btn' : 'tm-segb'} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  )
}

/** Today's Selected players table: By rank, By sender, By receiver, with Average rows per group. */
function PlayersView() {
  const { data, deal, setDeal, weights, laneName, playerOf } = useTM()
  const lanes = useLanes()
  const moves = activeMoves(deal)
  const players = (keys: string[]) => keys.flatMap(k => { const p = playerOf(k); return p ? [p] : [] })
  const remove = (player: Player) => {
    const m = moves.find(mv => playerOf(mv.key) === player)
    if (m) setDeal(d => removeMove(d, m.key))
  }
  const sides: TradeSelectedSide[] = lanes.map(id => ({
    id: `from-${id}`,
    title: id === FA ? 'Free agents picked up' : `${laneName(id)} sends`,
    players: players(moves.filter(m => m.from === id).map(m => m.key)),
    onRemove: remove,
  }))
  const receivingSides: TradeSelectedSide[] = [...lanes.filter(id => id !== FA), ...(faInDeal(deal) ? [FA] : [])].map(id => ({
    id: `to-${id}`,
    title: id === FA ? 'Dropped to waivers' : `${laneName(id)} gets`,
    players: players(moves.filter(m => m.to === id).map(m => m.key)),
    onRemove: remove,
  }))
  const destinationOf = (player: Player) => {
    const m = moves.find(mv => playerOf(mv.key) === player)
    return m ? `→ ${laneName(m.to, true)}` : null
  }
  return (
    <TradeSelectedBoard
      heading={null}
      labels={{ rank: 'By rank', teams: 'By sender', receiving: 'By receiver' }}
      sides={sides}
      receivingSides={receivingSides}
      destinationLabel={destinationOf}
      categories={data.tradeRanking.categories}
      weights={weights}
      playerValue={data.playerValue}
      equalPlayerValue={data.equalPlayerValue}
      rankedByKey={data.rankedByKey}
      equalRankedByKey={data.equalRankedByKey}
      teams={data.teams}
      weightsAdjusted={data.weightsAdjusted}
    />
  )
}

/** Today's per-category Z comparison: what the team gets against what it gives. No score. */
function SideBySide() {
  const { data, deal, laneName, playerOf, phone, weights, compareView, setCompareView, compareContext, setCompareContext } = useTM()
  const { id, tabs } = useFocusTeam()
  const viewMode = compareView
  const context = compareContext
  if (id == null) return null
  const moves = activeMoves(deal)
  const toPlayers = (keys: string[]) => keys.flatMap(k => { const p = playerOf(k); return p ? [p] : [] })
  const getsMoves = moves.filter(m => m.to === id)
  const givesMoves = moves.filter(m => m.from === id && m.to !== FA)
  const dropMoves = moves.filter(m => m.from === id && m.to === FA)
  const gets = toPlayers(getsMoves.map(m => m.key))
  const gives = toPlayers(givesMoves.map(m => m.key))
  const drops = toPlayers(dropMoves.map(m => m.key))
  const two = deal.teams.length === 2 && !faInDeal(deal)
  const other = two ? deal.teams.find(t => t !== id)! : null
  const many = deal.teams.length + (faInDeal(deal) ? 1 : 0) > 2
  const noteFor = (player: Player) => {
    if (!many) return null
    const g = getsMoves.find(m => playerOf(m.key) === player)
    if (g) return `from ${laneName(g.from)}`
    const s = givesMoves.find(m => playerOf(m.key) === player)
    return s ? `→ ${laneName(s.to, true)}` : null
  }
  const columns = categoryOnlyColumns(extraCountingCategories([...gets, ...gives]))
  const zGets = data.tradeRanking.referencePool.length && gets.length
    ? tradeSideCategoryZs(gets, data.tradeRanking.referencePool, data.tradeRanking.categories, data.tradeRanking.reverseCategories, viewMode)
    : null
  const zGives = data.tradeRanking.referencePool.length && gives.length
    ? tradeSideCategoryZs(gives, data.tradeRanking.referencePool, data.tradeRanking.categories, data.tradeRanking.reverseCategories, viewMode)
    : null
  let won = 0
  let lost = 0
  let even = 0
  if (zGets && zGives) {
    for (const cat of data.categories) {
      if ((weights[cat] ?? 1) === 0) continue
      const tone = categoryTone(zGets[cat], zGives[cat])
      if (tone === 'win') won++
      else if (tone === 'lose') lost++
      else even++
    }
  }
  const agg = viewMode === 'averages' ? aggregatePlayerAverages : aggregatePlayerStats
  const ctxValue = (list: Player[], key: 'minutes' | 'gp') => {
    if (!list.length) return '–'
    const v = agg(list)[key]
    return viewMode === 'averages' && key === 'minutes' ? v.toFixed(1) : String(Math.round(v))
  }
  const valueControls = (
    <>
      <Seg label="Values" value={viewMode} options={[['averages', 'Per game'], ['totals', 'Totals']]} onChange={setCompareView} />
      {phone
        ? <button type="button" className="mr-chip" aria-pressed={context} onClick={() => setCompareContext(!context)}>MIN &amp; GP</button>
        : <button type="button" className="tm-chk" aria-pressed={context} onClick={() => setCompareContext(!context)}><span className="tm-box" aria-hidden="true">✓</span>MIN &amp; GP</button>}
    </>
  )
  // Phones: the team chips get their own row, so a long team name never crushes them.
  const toolbar = phone ? (
    <>
      {tabs}
      <div className="tm-pvals">{valueControls}</div>
    </>
  ) : (
    <div className="tm-rh">
      {tabs || <span />}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>{valueControls}</div>
    </div>
  )
  if (!gets.length && !gives.length) {
    return <>{toolbar}<p className="tm-none" style={{ paddingTop: 16 }}>{drops.length ? `${laneName(id)} only drops players to waivers.` : `${laneName(id)} has no players in the deal yet.`}</p>{drops.length > 0 && <p className={phone ? 'mr-meta' : 'tm-hint'}>Dropped to waivers: {drops.map(p => p.player_name).join(', ')}.</p>}</>
  }
  return (
    <>
      {toolbar}
      <div className="tc-shell tc-shell--pro" style={{ marginTop: 12 }}>
        <div className="tc-shell__body">
          <TradeVersusComparison
            embedded
            proLayout
            compositeShooting
            teamA={null}
            teamB={null}
            playersA={[]}
            playersB={[]}
            viewMode={viewMode}
            tradeMode="team"
            playerValue={data.playerValue}
            tradeRanking={data.tradeRanking}
            weights={weights}
            scoringColumns={columns}
            packages={{
              leftTitle: laneName(id),
              leftHint: 'gets',
              leftPlayers: gets,
              rightTitle: two && other != null ? laneName(other) : laneName(id),
              rightHint: two ? 'gets' : 'gives',
              rightPlayers: gives,
              playerNote: noteFor,
            }}
          />
          {context && (
            <div className="tc-detail-grid">
              <div className="tc-detail-grid__grid" style={{ gridTemplateColumns: 'minmax(6.5rem, 1.15fr) repeat(2, minmax(3.25rem, 1fr))' }}>
                <div className="tc-detail-grid__head tc-detail-grid__head--left">Side</div>
                <div className="tc-detail-grid__head">MIN</div>
                <div className="tc-detail-grid__head">GP</div>
                <div className="tc-detail-grid__cell tc-detail-grid__team">{laneName(id)} gets</div>
                <div className="tc-detail-grid__cell">{ctxValue(gets, 'minutes')}</div>
                <div className="tc-detail-grid__cell">{ctxValue(gets, 'gp')}</div>
                <div className="tc-detail-grid__cell tc-detail-grid__team">{two && other != null ? `${laneName(other)} gets` : `${laneName(id)} gives`}</div>
                <div className="tc-detail-grid__cell">{ctxValue(gives, 'minutes')}</div>
                <div className="tc-detail-grid__cell">{ctxValue(gives, 'gp')}</div>
              </div>
            </div>
          )}
        </div>
        <div className="tc-shell__foot">
          <span>{CATEGORY_Z_NOTE}</span>
          <span>Bar = Z gap, toward the better side · within {EVEN_Z_GAP.toFixed(2)} = even</span>
        </div>
      </div>
      {zGets && zGives && (
        <p className={phone ? 'mr-meta' : 'tm-hint'}>
          Side by side: wins {won}, loses {lost}{even ? `, ${even} even` : ''}{data.categories.some(c => (weights[c] ?? 1) === 0) ? ' · punted categories left out' : ''}.
        </p>
      )}
      {drops.length > 0 && (
        <p className={phone ? 'mr-meta' : 'tm-hint'}>
          Dropped to waivers (not in GIVES): {drops.map(p => p.player_name).join(', ')}.
        </p>
      )}
      <p className={phone ? 'mr-meta' : 'tm-hint'}>
        Compares only the players traded to another team, by Z. Waiver drops are listed separately and do not change GIVES.
        Punted categories are marked and left out of the comparison. Click a category to see each player. MIN and GP are for context, not scored.
        The won–lost score is the roster before and after, under Roster impact.
      </p>
    </>
  )
}

const zText = (z: number | null) => (z == null ? '–' : signedZ(z))
const zClass = (z: number | null) => (z == null || Math.abs(z) < 0.005 ? 'same' : z > 0 ? 'up' : 'down')
const valueText = (cat: string, v: number, total: boolean) => (PERCENTAGE_CATEGORIES.has(cat) ? (v * 100).toFixed(1) : v.toFixed(total ? 1 : 2))
const changeText = (cat: string, delta: number, total: boolean) =>
  delta === 0 ? '–' : `${delta > 0 ? '+' : '−'}${PERCENTAGE_CATEGORIES.has(cat) ? Math.abs(delta * 100).toFixed(1) : Math.abs(delta).toFixed(total ? 1 : 2)}`

/** One team's roster before and after the deal, with "Who counts" folded next to it. */
function RosterImpact() {
  const ctx = useTM()
  const { data, deal, counts, setCounts, weights, mode, setMode, phone, laneName, periodLabel, whoOpen, setWhoOpen } = ctx
  const { id, tabs } = useFocusTeam()
  const impact: TeamImpact | null = useMemo(() => (id == null ? null : teamImpact({
    teamId: id,
    deal,
    scored: data.scored,
    byKey: data.scoredByKey,
    counts: counts[String(id)] ?? NO_COUNTS,
    categories: data.categories,
    reverseCategories: data.reverseCategories,
    weights,
    mode,
    totalZ: data.totalZ,
    rosterLimit: leagueRosterLimit(data.scored, data.teams.map(t => t.team_id)),
  })), [id, deal, data, counts, weights, mode])
  if (id == null || !impact) return null
  const total = mode === 'total'
  const teamCounts = counts[String(id)] ?? NO_COUNTS
  const setTeamCounts = (next: typeof teamCounts) => setCounts(all => ({ ...all, [String(id)]: next }))
  const offBefore = new Set(teamCounts.off)
  const beforeKeys = new Set(impact.before.map(s => s.key))
  const heldOf = new Map(impact.held.map(h => [h.player.key, h]))
  const zMove = avgZMove(impact.avgZBefore, impact.avgZAfter)
  const spread = (cat: string) => (PERCENTAGE_CATEGORIES.has(cat) ? 0.02 : Math.max(0.5, Math.abs(impact.rows.find(r => r.cat === cat)?.before ?? 1) * 0.12))
  const whoMeta = `${impact.before.length} of ${impact.roster.length} count before · ${impact.after.length} of ${impact.held.length} after${impact.changed ? ' · custom unticks' : ''}`
  const wl = `wins ${impact.won}, loses ${impact.lost}${impact.even ? `, ${impact.even} even` : ''}`
  const meta = `${total ? 'The players who count, added up' : 'Average per player who counts'} · per game · ${periodLabel}`
  const zHead = total ? 'the players who count, added up' : 'the average of the players who count'

  const byZ = (a: { key: string }, b: { key: string }) => {
    const sa = data.scoredByKey.get(a.key)
    const sb = data.scoredByKey.get(b.key)
    return (sb ? data.totalZ(sb) : 0) - (sa ? data.totalZ(sa) : 0)
  }
  type Kind = 'in' | 'out' | 'stay'
  const leavingKeys = new Set(impact.leaving.map(s => s.key))
  const whoRows: { s: TeamImpact['roster'][number]; kind: Kind }[] = [
    ...impact.joining.slice().sort(byZ).map(s => ({ s, kind: 'in' as Kind })),
    ...impact.leaving.slice().sort(byZ).map(s => ({ s, kind: 'out' as Kind })),
    ...impact.roster.filter(s => !leavingKeys.has(s.key)).sort(byZ).map(s => ({ s, kind: 'stay' as Kind })),
  ]
  const who = (
    <section className={phone ? 'mr-card' : 'tm-cwp'} aria-label={`Who counts on ${laneName(id)}`}>
      <div className="tm-cwh">
        <button type="button" className="tm-cwtog" aria-expanded={whoOpen} onClick={() => setWhoOpen(!whoOpen)}>
          <div className="tm-cwtx">
            <b className="tm-cwtt">Who counts on {laneName(id)}</b>
            <p className="tm-cwsum">{whoMeta}</p>
          </div>
          <Caret className={`tm-caret${whoOpen ? ' up' : ''}`} />
        </button>
        {impact.changed && <button type="button" className={phone ? 'mr-link' : 'tm-link'} onClick={() => setTeamCounts(NO_COUNTS)}>Reset</button>}
      </div>
      {whoOpen && (
        <>
          {phone && <p className="mr-meta">Everyone counts unless you untick him. Before and After are separate, so a player can count on one side only.</p>}
          <div className="tm-cwcols" aria-hidden="true"><span className="cp">Player</span>{!phone && <span className="ct">Per game · Z</span>}<span className="cb">Before</span><span className="ca">After</span></div>
          <ul className="tm-cwl">
            {whoRows.map(({ s, kind }) => {
              const idle = !playedInPeriod(s.player)
              const bOn = kind !== 'in' && beforeKeys.has(s.key)
              const aOn = kind !== 'out' && !!heldOf.get(s.key)?.counted
              const tag = kind === 'in' ? 'In' : kind === 'out' ? 'Out' : idle ? noGamesLabel(s.player) : s.player.injured ? 'Injured' : ''
              const tagCls = kind === 'in' ? 'joins' : kind === 'out' ? 'out' : 'inj'
              const name = <><span className="tm-cwnm">{s.player.player_name}</span>{tag && <span className={`tm-tag ${tagCls}`}>{tag}</span>}</>
              const rank = idle ? null : data.rankOf(s.player)
              return (
                <li key={s.key} className={`tm-cw${kind === 'in' ? ' in' : kind === 'out' ? ' out' : ''}${!bOn && !aOn ? ' off' : ''}`}>
                  {/* Like a row in a team's player list: headshot, name, info line, then the stat tiles. */}
                  <span className="tm-cwp1">
                    <PlayerHeadshot playerId={s.player.player_id} size={phone ? 36 : 40} />
                    <span className="tm-cwn">
                      <span className="tm-cwt">{name}</span>
                      <span className="tm-cws">{infoLine(s.player, rank)}</span>
                    </span>
                  </span>
                  <StatTiles s={s} compact={phone} className="tm-cwtiles" />
                  <span className="tm-cwc">
                    {kind === 'in' || idle ? <span className="tm-na">{idle ? '0 GP' : '–'}</span> : (
                      <button type="button" className="tm-cb" role="checkbox" aria-checked={bOn} aria-label={`${s.player.player_name} counts before the deal`}
                        onClick={() => setTeamCounts(toggleCount(teamCounts, s.key, 'before', bOn, offBefore.has(s.key)))}>
                        <span className="tm-box" aria-hidden="true">✓</span>
                      </button>
                    )}
                  </span>
                  <span className="tm-cwc">
                    {kind === 'out' || idle ? <span className="tm-na">{idle ? '0 GP' : '–'}</span> : (
                      <button type="button" className="tm-cb" role="checkbox" aria-checked={aOn} aria-label={`${s.player.player_name} counts after the deal`}
                        onClick={() => setTeamCounts(toggleCount(teamCounts, s.key, 'after', aOn, kind === 'stay' && offBefore.has(s.key)))}>
                        <span className="tm-box" aria-hidden="true">✓</span>
                      </button>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
          {!phone && <p className="tm-hint">Everyone counts unless you untick him. Before and After are separate, so a player can count on one side only.</p>}
        </>
      )}
    </section>
  )

  const sides = (
    <div className="tm-rsides">
      {[['Before the deal', impact.before.length, impact.roster.length, impact.avgZBefore], ['After the deal', impact.after.length, impact.held.length, impact.avgZAfter]].map(([label, n, of, z]) => (
        <div key={label as string} className="tm-rside">
          <span className="tm-rsl">{label}</span>
          <span className="tm-rsc">{n} of {of} count</span>
          <span className="tm-rsz">avg Z <b className={`tm-zv ${z == null ? 'same' : (z as number) >= 0 ? 'up' : 'down'}`}>{z == null ? '–' : signedZ(z as number)}</b></span>
        </div>
      ))}
      {!phone && <div className={`tm-zmove ${zMove.tone}`}>{zMove.text}</div>}
    </div>
  )
  const bar = (r: TeamImpact['rows'][number]) => {
    const raw = Math.abs(r.after - r.before)
    const width = r.change === 0 ? 0 : Math.min(1, Math.max(0.06, raw / spread(r.cat))) * 50
    return (
      <span className="tm-bar" style={phone ? undefined : { display: 'block' }}>
        <span className="mid" />
        {r.change !== 0 && (
          <span className="fill" style={{ [r.change > 0 ? 'left' : 'right']: '50%', width: `${width.toFixed(1)}%`, background: r.punted ? 'var(--ui-track-3)' : r.change > 0 ? 'var(--ui-good-solid)' : 'var(--ui-danger-solid)' }} />
        )}
      </span>
    )
  }
  const modeSeg = <Seg label="Roster values" value={mode} options={[['average', 'Avg per player'], ['total', 'Total']]} onChange={setMode} />

  if (phone) {
    return (
      <>
        {tabs}
        {modeSeg}
        {sides}
        <p className={`tm-zmove ${zMove.tone}`}>{zMove.text}</p>
        {impact.overBy > 0 && <p className="tm-overwarn">{laneName(id)} is {impact.overBy} over the roster limit. Scores include every player until a drop is chosen.</p>}
        <Table aria-label="Category by category" size="own" head="own" className="tm-pt" boxClassName="tm-tw">
          <thead><tr><th scope="col" className="l">Cat</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Change</th><th scope="col"><span className="sr-only">Direction</span></th></tr></thead>
          <tbody>
            {impact.rows.map(r => (
              <tr key={r.cat} className={r.punted ? 'punted' : ''}>
                <td className="l"><b>{CATEGORY_LABELS[r.cat] ?? r.cat}</b></td>
                <td className="numf"><span>{valueText(r.cat, r.before, total)}</span><span className={`zs ${zClass(r.zBefore)}`}>Z {zText(r.zBefore)}</span></td>
                <td className="numf"><b>{valueText(r.cat, r.after, total)}</b><span className={`zs ${zClass(r.zAfter)}`}>Z {zText(r.zAfter)}</span></td>
                <td className={r.punted ? 'same' : r.change > 0 ? 'up' : r.change < 0 ? 'down' : 'same'}><b className="numf">{changeText(r.cat, r.delta, total)}</b></td>
                <td>{bar(r)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
        <div className="tm-pfoot"><span><b>{laneName(id)}</b> {wl}</span><span>{meta}. Z is {zHead}.</span></div>
        {who}
      </>
    )
  }
  return (
    <>
      <div className="tm-rh">
        {tabs || <span />}
        {modeSeg}
      </div>
      {sides}
      {impact.overBy > 0 && <p className="tm-overwarn">{laneName(id)} is {impact.overBy} over the roster limit. Scores include every player until a drop is chosen.</p>}
      <div className="tm-rgrid">
        <div className="tm-rtable">
          <Table aria-label="Category by category" size="own" head="own" box={false} className="tm-tbl">
            <thead>
              <tr><th scope="col" className="l">Cat</th><th scope="col">Before</th><th scope="col" className="zh">Z</th><th scope="col">After</th><th scope="col" className="zh">Z</th><th scope="col">Change</th><th scope="col" style={{ width: '22%' }}><span className="sr-only">Direction</span></th></tr>
            </thead>
            <tbody>
              {impact.rows.map(r => (
                <tr key={r.cat} className={r.punted ? 'punted' : ''}>
                  <td className="l cat">{CATEGORY_LABELS[r.cat] ?? r.cat}{r.punted && <span className="pn">punted</span>}</td>
                  <td className="bef">{valueText(r.cat, r.before, total)}</td>
                  <td className="zt"><span className={`tm-zv ${zClass(r.zBefore)}`}>{zText(r.zBefore)}</span></td>
                  <td className="aft">{valueText(r.cat, r.after, total)}</td>
                  <td className="zt"><span className={`tm-zv ${zClass(r.zAfter)}`}>{zText(r.zAfter)}</span></td>
                  <td className={`tm-num ${r.punted ? 'same' : r.change > 0 ? 'up' : r.change < 0 ? 'down' : 'same'}`}>{changeText(r.cat, r.delta, total)}</td>
                  <td style={{ paddingLeft: 10 }}>{bar(r)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="tm-hint">{meta}. Z is {zHead}. Change and the bar compare the numbers before and after: higher wins the category.</p>
        </div>
        {who}
      </div>
      <div className="tm-rfoot"><span><b>{laneName(id)}</b> {wl}</span><span>{whoMeta}</span></div>
    </>
  )
}

