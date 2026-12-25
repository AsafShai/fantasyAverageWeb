import { useState, type ReactNode } from 'react'
import { WeightSliders } from '../../components/playerRankings/WeightSliders'
import { BottomSheet } from '../../ui'
import { CATEGORY_LABELS } from '../../utils/playerRankings'
import { getHeatmapColor, getTextColor } from '../../utils/colorUtils'
import { useIsDarkTheme } from '../../hooks/useIsDarkTheme'
import type { ScoredPlayer } from '../../components/rosterLab/rosterMath'
import { FA, moveOf, ownerLane } from './dealModel'
import { WEIGHTS_NOTE, useWeightsState } from './helpers'
import { infoLine, noGamesLabel, perGameText, pickerLine, signedZ, zHeat } from './analysis'
import { playedInPeriod } from './scoreTrade'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import { MyTeamMark } from '../../components/MyTeamMark'
import { useTM } from './context'




const SlidersIcon = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <path d="M3 5.75A.75.75 0 0 1 3.75 5h12.5a.75.75 0 0 1 0 1.5H3.75A.75.75 0 0 1 3 5.75ZM3 10a.75.75 0 0 1 .75-.75h12.5a.75.75 0 0 1 0 1.5H3.75A.75.75 0 0 1 3 10Zm0 4.25a.75.75 0 0 1 .75-.75h12.5a.75.75 0 0 1 0 1.5H3.75a.75.75 0 0 1-.75-.75Z" />
    <circle cx="7" cy="5.75" r="1.6" /><circle cx="13" cy="10" r="1.6" /><circle cx="9" cy="14.25" r="1.6" />
  </svg>
)

export const Caret = ({ className = 'tm-caret' }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <path fillRule="evenodd" d="M5.22 7.22a.75.75 0 0 1 1.06 0L10 10.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 8.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
  </svg>
)

export const SearchIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="9" cy="9" r="6" /><path d="M14 14l4 4" />
  </svg>
)

/** The sliders themselves, with Reset; in the desktop panel and the phone sheet. */
function WeightsBody() {
  const { setWeights } = useTM()
  const { categories, effective, adjusted } = useWeightsState()
  const [resetKey, setResetKey] = useState(0)
  return (
    <>
      <WeightSliders key={`${categories.join(',')}:${resetKey}`} categories={categories} initialWeights={effective} onCommit={setWeights} />
      {adjusted && (
        <div className="tm-wpf">
          <button
            type="button"
            className="tm-wreset"
            onClick={() => { setWeights({ ...effective, ...Object.fromEntries(categories.map(c => [c, 1])) }); setResetKey(k => k + 1) }}
          >
            Reset to even
          </button>
        </div>
      )}
    </>
  )
}

/** Desktop: the chip in the pinned row, and the sliders dropping down over the page. */
export function DesktopWeights() {
  const [open, setOpen] = useState(false)
  const w = useWeightsState()
  return (
    <>
      <button
        type="button"
        className={`tm-wbtn${w.adjusted ? ' adj' : ''}${open ? ' on' : ''}`}
        aria-expanded={open}
        aria-label={`Category weights: ${w.summary}`}
        onClick={() => setOpen(o => !o)}
      >
        <SlidersIcon />
        <span>Weights</span>
        <b className="tm-wbs">{w.text}</b>
        <Caret className="tm-wcar" />
      </button>
      {open && (
        <section className="tm-wpanel" aria-label="Category weights">
          <div>
            <b className="tm-wtitle">Category weights</b>
            <p className="tm-wnote">{WEIGHTS_NOTE}</p>
          </div>
          <WeightsBody />
          <div className="tm-wpf">
            <button type="button" className="tm-wdone" onClick={() => setOpen(false)}>Done</button>
          </div>
        </section>
      )}
    </>
  )
}

/** Phone: the chip next to the period chips, and the sliders in a half-height sheet. */
export function PhoneWeights() {
  const [open, setOpen] = useState(false)
  const w = useWeightsState()
  return (
    <>
      <button
        type="button"
        className={`tm-pwbtn${w.adjusted ? ' adj' : ''}${open ? ' on' : ''}`}
        aria-expanded={open}
        aria-label={`Category weights: ${w.summary}`}
        onClick={() => setOpen(true)}
      >
        <SlidersIcon />
        <b>{w.short}</b>
      </button>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Category weights"
        className="tm-wsheet"
        action={<button type="button" className="mr-link" onClick={() => setOpen(false)}>Done</button>}
      >
        <p className="tm-wnote" style={{ margin: 0 }}>{WEIGHTS_NOTE}</p>
        <WeightsBody />
      </BottomSheet>
    </>
  )
}

/** A team's category ranks over the period, as a heatmap (green is best). */
export function RankStrip({ teamId }: { teamId: number }) {
  const { data, periodLabel } = useTM()
  const teamsCount = data.teams.length
  const dark = useIsDarkTheme()
  const ranks = data.ranksByTeam.get(teamId)
  if (!ranks) return null
  const cats = data.categories.filter(c => ranks[c] != null)
  const n = Math.max(teamsCount, ...cats.map(c => ranks[c]))
  const norm = (r: number) => (n > 1 ? (r - 1) / (n - 1) : 0.5)
  return (
    <div className="tm-rk" title={`Where ${data.teamName(teamId)} stands in the league today, per category: ${n} is best, 1 is worst.`}>
      <p className="tm-lab">Category rankings · {periodLabel}</p>
      <div className="tm-rkr tm-rkhd" aria-hidden="true">
        {cats.map(c => <span key={c} role="img" className="tm-rkc">{CATEGORY_LABELS[c] ?? c}</span>)}
      </div>
      <div className="tm-rkr">
        {cats.map(c => (
          <span key={c} role="img" className="tm-rkc" aria-label={`${c} rank ${ranks[c]}`} style={{ background: getHeatmapColor(norm(ranks[c]), dark), color: getTextColor(norm(ranks[c]), dark) }}>
            {ranks[c]}
          </span>
        ))}
      </div>
    </div>
  )
}

/** One row in a dropdown list: tick to add, untick to take out. */
export function FindRow({ s, showOwner, tiles = false, onToggle }: { s: ScoredPlayer; showOwner: boolean; tiles?: boolean; onToggle: () => void }) {
  const { deal, laneName, data, phone } = useTM()
  const m = moveOf(deal, s.key)
  const on = !!m
  const owner = ownerLane(s.player)
  const z = data.totalZ(s)
  const rank = playedInPeriod(s.player) ? (data.rankOf(s.player) ?? (s.rank > 0 ? s.rank : null)) : null
  const sub = m
    ? m.to === FA ? `Dropped by ${laneName(m.from)}`
      : m.to == null ? (m.from === FA ? 'Waits for a team to pick him up' : 'Waits for another team')
        : `${m.from === FA ? 'Picked up by' : 'Goes to'} ${laneName(m.to)}`
    : phone ? infoLine(s.player) : tiles ? infoLine(s.player, rank) : pickerLine(s.player, rank)
  const ownerName = owner === FA ? 'Free agent' : laneName(owner)
  const ownerTag = <span className={`tm-own${owner === FA ? ' fa' : ''}`} title={ownerName}>{ownerName}</span>
  return (
    <li className={on ? 'on' : ''}>
      <button
        type="button"
        className="tm-ck"
        role="checkbox"
        aria-checked={on}
        aria-label={on ? `Take ${s.player.player_name} out of the deal` : `Add ${s.player.player_name} to the deal${owner === FA ? ', a free agent' : `, from ${laneName(owner)}`}`}
        onClick={onToggle}
      >
        <span className="tm-box" aria-hidden="true">✓</span>
        <PlayerHeadshot playerId={s.player.player_id} size={phone || tiles ? (phone ? 36 : 40) : 32} />
        <span className="tm-ckn">
          <span className="tm-cknt">
            <b>{s.player.player_name}</b>
            {s.player.injured && <em className="tm-rtag">Injured</em>}
          </span>
          <span className={`tm-cks${on ? ' to' : ''}`}>{sub}</span>
          {/* Phones: the team goes on its own line, so a long team name never squeezes the player. */}
          {showOwner && phone && ownerTag}
        </span>
        {showOwner && !phone && ownerTag}
        {/* Phones show Z in the tile strip under the row. */}
        {!phone && <span className={`tm-z ${!playedInPeriod(s.player) ? '' : z >= 0 ? 'up' : 'down'}`}>{playedInPeriod(s.player) ? `Z ${signedZ(z)}` : noGamesLabel(s.player)}</span>}
        {phone && <StatTiles s={s} compact className="tm-cktiles" />}
        {/* Desktop lists: the same strip as the phone, under the row. */}
        {!phone && tiles && <StatTiles s={s} className="tm-cktiles" />}
      </button>
    </li>
  )
}

/** The dropdown under a search field: hint, rows, "n more", Done. */
export function FindDropdown({ rows, hint, more, empty, onClose, children }: {
  rows: ReactNode[]
  hint?: string
  more?: string
  empty: string
  onClose: () => void
  children?: ReactNode
}) {
  return (
    <div className="tm-fdrop">
      {hint && <p className="tm-fhint">{hint}</p>}
      {children}
      {rows.length > 0 ? <ul className="tm-ckl">{rows}</ul> : <p className="tm-fnone">{empty}</p>}
      <div className="tm-ffoot">
        <span>{more}</span>
        <button type="button" className="tm-fdone" onClick={onClose}>Done</button>
      </div>
    </div>
  )
}

/** Team name with the app's My Team badge when this is the user's team. */
export function TeamLabel({ id, name }: { id: number; name: string }) {
  return (
    <span className="tm-tlabel">
      <span className="tm-tlabeln">{name}</span>
      <MyTeamMark teamId={id} />
    </span>
  )
}




/**
 * A player's 8 categories and total Z as small tiles, each coloured by his Z in
 * that category on the same red-to-green scale as the team rankings strip. A
 * punted category stays grey with its value struck through. `compact` is the
 * phone size.
 */
export function StatTiles({ s, compact = false, className = '' }: { s: ScoredPlayer; compact?: boolean; className?: string }) {
  const { data, weights } = useTM()
  const dark = useIsDarkTheme()
  const played = playedInPeriod(s.player)
  const tile = (key: string, label: string, value: string, heat: number | null, off = false) => (
    <span
      key={key}
      className={`tm-tile${off ? ' off' : ''}${heat == null ? ' plain' : ''}`}
      style={heat == null || off ? undefined : { background: getHeatmapColor(heat, dark), color: getTextColor(heat, dark) }}
    >
      <i>{label}</i>
      <b>{value}</b>
    </span>
  )
  const z = data.totalZ(s)
  return (
    <span role="group" className={`tm-tiles${compact ? ' compact' : ''} ${className}`.trim()} aria-label={`${s.player.player_name}, per game`}>
      {data.categories.map(c => {
        const punted = (weights[c] ?? 1) === 0
        return tile(c, CATEGORY_LABELS[c] ?? c, played ? perGameText(s.player, c) : '–', played ? zHeat(s.zScores[c] ?? 0) : null, punted)
      })}
      {tile('Z', 'Z', played ? signedZ(z) : '–', played ? zHeat(z * 2) : null)}
    </span>
  )
}

