// The pieces of the player page's Shooting tab, shared by the desktop tab
// (ShootingTab), the phone tab (mobile/profile/ShootingTabMobile) and the
// mockups page. Season so far only, no forecast. Pictures and plain words first;
// σ and the definitions sit in small print and tooltips.
import { Fragment } from 'react'
import InfoTip from '../InfoTip'
import type { ShootingStatLine, ShotLayer, ShotTypeLine, ShotZoneKey, ShotZoneLine } from '../../types/api'
import { BASELINE_OPTIONS } from '../../utils/trendsShared'
import { RangeStrip } from './RangeStrip'
import { usePeriod } from './period'
import { NORMAL_SIGMA, SAME_SHOTS, ZONES, fgSplitSummary, fmtPct, pctOf, signed, threesSummary, verdict, vsLeague } from './format'

const TILE_BOX = 'rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-3 py-2.5'
const MUTED = 'text-gray-500 dark:text-gray-400'
const FAINT = 'text-gray-400 dark:text-gray-500'

/** The board's two Baseline choices (2 = prior 2 seasons, 1 = last season only). */
export function BaselineSwitch({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className={MUTED}>Baseline</span>
      <div className="flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-xs">
        {BASELINE_OPTIONS.map(([n, label, help]) => (
          <button key={n} type="button" onClick={() => onChange(n)} aria-pressed={value === n} title={help}
            className={`px-2.5 py-1 ${value === n ? 'bg-blue-600 text-white' : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}>{label}</button>
        ))}
      </div>
    </div>
  )
}

/** One shooting stat: season % against the Baseline, with the normal range drawn around it. */
export function BreakdownTile({ line, baselineSeasons, className = TILE_BOX }: { line: ShootingStatLine; baselineSeasons: number; className?: string }) {
  const period = usePeriod()
  const b = line.baselines.find(x => x.baseline_seasons === baselineSeasons) ?? line.baselines[0]
  const season = line.pct
  const base = b?.pct ?? null
  const sigma = b?.sigma ?? null
  const judged = season != null && base != null && sigma != null && b.normal_low != null && b.normal_high != null
  const outside = judged && Math.abs(sigma) >= NORMAL_SIGMA
  const lo = judged ? Math.floor(Math.min(season, b.normal_low!) - 2) : 0
  const hi = judged ? Math.ceil(Math.max(season, b.normal_high!) + 2) : 100
  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[11px] font-semibold uppercase tracking-wide ${MUTED}`}>{line.stat}</span>
        {judged && (
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${outside ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900' : 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`}>
            {verdict(sigma)}
          </span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2 tabular-nums">
        <span className="text-2xl font-bold text-gray-900 dark:text-gray-100">{season == null ? '–' : `${season.toFixed(1)}%`}</span>
        {base != null ? (
          <span className={`inline-flex items-center gap-1 text-sm ${MUTED}`}>
            baseline {base.toFixed(1)}%
            {b.adjusted && (
              <InfoTip title="FG% Baseline" body={`Adjusted for his mix of 2s and 3s: his earlier 2P% and 3P% weighted by his share of each ${period.when}${b.plain_pct != null ? ` (plain FG% before: ${b.plain_pct.toFixed(1)}%)` : ''}. More threes means a lower FG% at the same accuracy.`} />
            )}
          </span>
        ) : (
          <span className={`text-sm ${MUTED}`}>no Baseline: no earlier seasons</span>
        )}
      </div>
      {judged ? (
        <>
          <RangeStrip className="mt-2 h-5" min={lo} max={hi} bandLo={b.normal_low!} bandHi={b.normal_high!} baseline={base} value={season} outside={outside} />
          <div className={`mt-0.5 flex justify-between text-[10px] tabular-nums ${FAINT}`}>
            <span>{lo}%</span>
            <span>{line.made}/{line.attempts} · {signed(sigma, 1)}σ</span>
            <span>{hi}%</span>
          </div>
        </>
      ) : (
        <div className={`mt-2 text-[10px] tabular-nums ${FAINT}`}>{line.made}/{line.attempts}</div>
      )}
      {judged && !b.enough && (
        <div className={`mt-1 text-[10px] ${FAINT}`}>Baseline from few earlier shots ({b.attempts}); read it loosely.</div>
      )}
    </div>
  )
}

function SummaryChip({ label, value, valueClassName = 'text-gray-900 dark:text-gray-100', note, small, tip, className = 'rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2' }: {
  label: string; value: string; valueClassName?: string; note?: string; small: string; tip: string; className?: string
}) {
  return (
    <div className={className}>
      <div className={`inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide ${MUTED}`}>
        {label}<InfoTip title={label} body={tip} />
      </div>
      <div className="tabular-nums">
        <span className={`text-lg font-bold ${valueClassName}`}>{value}</span>
        {note && <span className="ml-2 text-xs font-semibold text-gray-700 dark:text-gray-200">{note}</span>}
      </div>
      <div className={`text-[11px] tabular-nums ${MUTED}`}>{small}</div>
    </div>
  )
}

const EFG_DEF = 'eFG%: FG% with a made three counting as 1.5 makes.'

/** Two chips: how easy his shots are (expected eFG%) and makes against the league on the same shots (actual minus expected). */
export function QualitySummary({ layer, chipClassName }: { layer: ShotLayer; chipClassName?: string }) {
  const [last, now] = layer.quality
  if (now?.xefg == null) return null
  const dq = last?.xefg != null ? now.xefg - last.xefg : null
  const sm = now.shot_making
  const smSigma = now.shot_making_sigma
  return (
    <>
      <SummaryChip className={chipClassName} label="Shot difficulty"
        value={dq == null ? 'This season only' : Math.abs(dq) < SAME_SHOTS ? 'Same as last season' : dq > 0 ? 'Easier than last season' : 'Harder than last season'}
        small={`League eFG% on shots like his: ${last?.xefg != null ? `${last.xefg.toFixed(1)} → ` : ''}${now.xefg.toFixed(1)}`}
        tip={`How easy his shots are: what the league makes on shots like his, by area and distance (ESPN play-by-play, this season and last, his own shots left out). Higher = easier. ${EFG_DEF} It doesn't see defenders.`} />
      {sm != null && (
        <SummaryChip className={chipClassName} label="Makes vs the league"
          value={vsLeague(sm)}
          valueClassName={Math.abs(sm) < 0.05 ? undefined : sm > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}
          note={smSigma != null ? `${smSigma >= NORMAL_SIGMA ? '▲ ' : smSigma <= -NORMAL_SIGMA ? '▼ ' : ''}${signed(smSigma, 1)}σ` : ''}
          small={`on the same shots, eFG% points${last?.shot_making != null ? ` · last season ${vsLeague(last.shot_making).toLowerCase()}` : ''}`}
          tip={`His eFG% minus the league's on shots like his: how many more or fewer he makes than the league would on the same shots, in eFG% points. ${EFG_DEF} σ: the same luck test as the tiles (inside ±${NORMAL_SIGMA} is normal).`} />
      )}
    </>
  )
}

/** FG% last season → this season, split into shot choice (which areas he shot from) and
 *  shot making (how many went in, in the same areas), led by one plain sentence. */
export function FgChangeSplit({ layer, headingClassName }: { layer: ShotLayer; headingClassName: string }) {
  const period = usePeriod()
  const { fg_last: last, fg_now: now, mix_effect: mix } = layer
  if (last == null || now == null || mix == null) return null
  const total = now - last
  const rest = total - mix
  const parts: [string, string, number][] = [
    ['Shot choice', 'which areas he shot from', mix],
    ['Shot making', 'how many went in', rest],
  ]
  const scale = Math.max(1, ...parts.map(([, , v]) => Math.abs(v)))
  return (
    <div>
      <h3 className={`${headingClassName} inline-flex flex-wrap items-center gap-1`}>
        Why his FG% {total < 0 ? 'dropped' : 'rose'}: {last.toFixed(1)}% → {now.toFixed(1)}%
        <span className={`font-normal ${MUTED}`}>({signed(total, 1)})</span>
        <InfoTip title="Shot choice vs shot making" body={`Shot choice: his FG% if he had made each area's shots at last season's rate, with his mix of areas (rim, mid-range, threes) ${period.when}, minus last season's FG%. Shot making: the rest of the change, i.e. how many went in from the same areas. The two add up to the change. Areas from ESPN play-by-play, totals from our box scores (${layer.seasons[0]} vs ${period.key}).`} />
      </h3>
      <p className="mb-2 text-xs text-gray-700 dark:text-gray-200">{fgSplitSummary(mix, rest)}</p>
      <div className={`mb-1 text-right text-[10px] uppercase tracking-wide ${FAINT}`}>FG% points</div>
      <div className="space-y-2">
        {parts.map(([label, sub, v]) => (
          <div key={label} className="grid grid-cols-[8.5rem_minmax(0,1fr)_3rem] items-center gap-2 text-xs">
            <span>
              <span className="block font-medium text-gray-700 dark:text-gray-200">{label}</span>
              <span className={`block text-[10px] ${FAINT}`}>{sub}</span>
            </span>
            <div className="relative h-3 rounded-full bg-gray-100 dark:bg-gray-800" aria-hidden="true">
              <div className="absolute inset-y-0 left-1/2 w-px bg-gray-400 dark:bg-gray-500" />
              <div className={`absolute inset-y-0 rounded-full ${v < 0 ? 'bg-red-500/80' : 'bg-emerald-500/80'}`}
                style={v < 0 ? { right: '50%', width: `${(Math.abs(v) / scale) * 50}%` } : { left: '50%', width: `${(v / scale) * 50}%` }} />
            </div>
            <span className="text-right tabular-nums font-semibold text-gray-900 dark:text-gray-100" aria-label={`${label}: ${signed(v, 1)} FG% points`}>{signed(v, 1)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Two-side legend: grey = last season, blue = this season (or the time frame). */
export function SeasonKey({ seasons, extra }: { seasons: string[]; extra?: string }) {
  return (
    <div className={`flex flex-wrap gap-x-4 gap-y-1 text-[11px] mb-1 ${MUTED}`}>
      <span><i className="mr-1.5 inline-block h-2 w-3 rounded-sm bg-gray-300 dark:bg-gray-600 align-[0px]" />{seasons[0]}</span>
      <span><i className="mr-1.5 inline-block h-2 w-3 rounded-sm bg-blue-500 align-[0px]" />{seasons[1]}</span>
      {extra && <span className="ml-auto">{extra}</span>}
    </div>
  )
}

// label | share of shots | FG% | league | made/att | makes/game (from sm up)
const ZONE_GRID = 'grid grid-cols-[4.25rem_minmax(0,1fr)_2.75rem_2.75rem_3.75rem] sm:grid-cols-[7rem_minmax(0,1fr)_3.25rem_3.25rem_4.5rem_4.25rem] gap-x-2 sm:gap-x-3 items-center'
const LEAGUE_TIP = 'The league’s FG% in this area this season (ESPN play-by-play).'

/** Column names for the area list. */
function ZoneHeader() {
  const h = `text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap ${FAINT}`
  return (
    <div className={`${ZONE_GRID} px-1 pb-1 border-b border-gray-200 dark:border-gray-700`}>
      <span />
      {/* the long name only where the list has the card's full width (beside the chart from xl up) */}
      <span className={h}><span className="sm:hidden xl:inline">Share</span><span className="hidden sm:inline xl:hidden">Share of shots</span></span>
      <span className={`${h} text-right`}>FG%</span>
      <span className={`${h} text-right`} title={LEAGUE_TIP}>League</span>
      <span className={`${h} text-right`}>Made/att</span>
      <span className={`${h} text-right hidden sm:block`} title="Makes a game in this area">Makes/game</span>
    </div>
  )
}

const FEW = 10 // this season's attempts under this: the type's FG% is drawn faded

/** One shot type inside the open area: share of the area's shots, FG%, league, made/att, a game. */
function TypeRow({ t, areaAtt, games }: { t: ShotTypeLine; areaAtt: number[]; games: number[] }) {
  return (
    <div className={`${ZONE_GRID} gap-y-0.5 px-1 py-1 border-t border-blue-100/70 dark:border-blue-900/40 first:border-t-0`}>
      <span className="row-span-2 pl-2 text-[11px] font-medium text-gray-600 dark:text-gray-300">{t.kind}</span>
      {([0, 1] as const).map(i => {
        const now = i === 1
        const few = now && t.attempts[1] < FEW
        const num = now ? `font-semibold ${few ? FAINT : 'text-gray-900 dark:text-gray-100'}` : FAINT
        const share = areaAtt[i] ? (t.attempts[i] / areaAtt[i]) * 100 : 0
        return (
          <Fragment key={i}>
            <span className="flex items-center gap-2 min-w-0">
              <span className={`block h-1.5 shrink-0 rounded-sm ${now ? 'bg-blue-400' : 'bg-gray-300 dark:bg-gray-600'}`} style={{ width: `${Math.max(1.5, share * 0.7)}%` }} />
              <span className={`text-[10px] tabular-nums ${now ? 'text-gray-600 dark:text-gray-300' : FAINT}`}>{share.toFixed(0)}%</span>
            </span>
            <span className={`text-right text-[11px] tabular-nums ${num}`} title={few ? `Only ${t.attempts[1]} shots` : undefined}>{fmtPct(pctOf(t.made[i], t.attempts[i]))}</span>
            <span className={`text-right text-[11px] tabular-nums ${FAINT}`}>{now ? fmtPct(t.league_pct) : ''}</span>
            <span className={`text-right text-[11px] tabular-nums ${num}`}>{t.made[i]}/{t.attempts[i]}</span>
            <span className={`text-right text-[11px] tabular-nums hidden sm:block ${num}`}>{games[i] ? (t.made[i] / games[i]).toFixed(1) : '–'}</span>
          </Fragment>
        )
      })}
    </div>
  )
}

/** One area, two lines: last season (grey) over this season (blue), the numbers lined up under each other.
 *  The row is a button: it highlights the area on the shot chart and opens its shot types (click again to close). */
function ZoneRow({ z, total, maxShare, games, on, onPick }: {
  z: ShotZoneLine; total: number[]; maxShare: number; games: number[]; on: boolean; onPick: () => void
}) {
  const period = usePeriod()
  const meta = ZONES[z.key]
  const share = [0, 1].map(i => (total[i] ? (z.attempts[i] / total[i]) * 100 : 0))
  const fg = [0, 1].map(i => pctOf(z.made[i], z.attempts[i]))
  const d = fg[0] != null && fg[1] != null ? fg[1] - fg[0] : null
  const line = (i: 0 | 1) => {
    const now = i === 1
    const num = now ? 'text-gray-900 dark:text-gray-100 font-semibold' : FAINT
    return (
      <Fragment key={i}>
        <span className="flex items-center gap-2 min-w-0">
          <span className={`block h-2 rounded-sm ${now ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-600'}`} style={{ width: `${(share[i] / maxShare) * 100}%` }} />
          <span className={`text-[10px] tabular-nums ${now ? 'text-gray-600 dark:text-gray-300' : FAINT}`}>{share[i].toFixed(1)}%</span>
        </span>
        <span className={`text-right text-xs tabular-nums whitespace-nowrap ${num}`}>
          {fmtPct(fg[i])}
          {now && d != null && <span className={`ml-0.5 text-[10px] ${d >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{d >= 0 ? '▲' : '▼'}</span>}
        </span>
        <span className={`text-right text-xs tabular-nums ${MUTED}`}>{now ? fmtPct(z.league_pct) : ''}</span>
        <span className={`text-right text-xs tabular-nums ${num}`}>{z.made[i]}/{z.attempts[i]}</span>
        <span className={`text-right text-xs tabular-nums hidden sm:block ${num}`}>{games[i] ? (z.made[i] / games[i]).toFixed(1) : '–'}</span>
      </Fragment>
    )
  }
  return (
    <>
      <button type="button" onClick={onPick} aria-expanded={on} aria-controls={`zone-types-${z.key}`}
        className={`${ZONE_GRID} w-full gap-y-0.5 py-1.5 px-1 text-left rounded-md border-b border-gray-100 dark:border-gray-800 ${
          on ? 'bg-blue-50 dark:bg-blue-900/25 ring-1 ring-blue-300 dark:ring-blue-700' : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'}`}
        aria-label={`${meta.name}: share of shots ${share[0].toFixed(1)}% then ${share[1].toFixed(1)}%, FG% ${fmtPct(fg[0])} then ${fmtPct(fg[1])}, league ${fmtPct(z.league_pct)}, made ${z.made[0]} of ${z.attempts[0]} then ${z.made[1]} of ${z.attempts[1]}. Shot types, and highlight on the shot chart`}>
        <span className="row-span-2 text-xs">
          <span className={`flex items-center gap-1 font-semibold ${on ? 'text-blue-700 dark:text-blue-300' : 'text-gray-700 dark:text-gray-200'}`}>
            <svg viewBox="0 0 8 10" aria-hidden="true" className={`h-2.5 w-2 shrink-0 transition-transform ${on ? 'rotate-90' : ''}`}><path d="M1 1 L6 5 L1 9" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
            {meta.name}
          </span>
          {meta.sub && <span className={`block pl-3 text-[10px] ${FAINT}`}>{meta.sub}</span>}
        </span>
        {line(0)}
        {line(1)}
      </button>
      {on && (
        <div id={`zone-types-${z.key}`} className="mb-1 rounded-b-md bg-blue-50/60 dark:bg-blue-900/15 pb-1">
          <div className={`${ZONE_GRID} px-1 pt-1.5 pb-0.5`}>
            <span className={`col-span-2 pl-2 text-[10px] font-semibold uppercase tracking-wide ${FAINT}`}>Shot types<span className="hidden sm:inline"> · share of this area</span></span>
          </div>
          {z.types.length
            ? z.types.map(t => <TypeRow key={t.kind} t={t} areaAtt={z.attempts} games={games} />)
            : <p className={`px-3 py-1 text-[11px] ${FAINT}`}>No shots here.</p>}
          <p className={`px-3 pt-1 text-[10px] ${FAINT}`}>From ESPN's play descriptions. League: the league on that type in this area. Faded: under {FEW} shots {period.when}.</p>
        </div>
      )}
    </>
  )
}

/** The area list: legend, header, one button per area (highlights it on the chart and opens its shot types). */
export function ZoneList({ layer, zone, onPick }: { layer: ShotLayer; zone: ShotZoneKey | null; onPick: (k: ShotZoneKey | null) => void }) {
  const period = usePeriod()
  const total = [0, 1].map(i => layer.zones.reduce((s, z) => s + z.attempts[i], 0))
  const maxShare = Math.max(1, ...layer.zones.flatMap(z => [0, 1].map(i => (total[i] ? (z.attempts[i] / total[i]) * 100 : 0))))
  return (
    <>
      <SeasonKey seasons={[layer.seasons[0], period.key]} extra={`${layer.games[0]} and ${layer.games[1]} games`} />
      <ZoneHeader />
      {layer.zones.map(z => (
        <ZoneRow key={z.key} z={z} total={total} maxShare={maxShare} games={layer.games} on={zone === z.key}
          onPick={() => onPick(zone === z.key ? null : z.key)} />
      ))}
    </>
  )
}

// type | last season | now | league | now vs league
const THREES_GRID = 'grid grid-cols-[minmax(0,1fr)_2.75rem_3.5rem_2.75rem_4.25rem] sm:grid-cols-[minmax(0,1fr)_3.25rem_3.75rem_3.25rem_4.75rem] items-center gap-x-2'

/** One kind of three: his 3P% last season and now, the league's, and how far from the league he is now. */
function ThreeTypeRow({ t, games }: { t: ShotTypeLine; games: number }) {
  const period = usePeriod()
  const last = pctOf(t.made[0], t.attempts[0])
  const now = pctOf(t.made[1], t.attempts[1])
  const few = t.attempts[1] < FEW
  const d = last != null && now != null ? now - last : null
  const gap = now != null && t.league_pct != null ? now - t.league_pct : null
  return (
    <div className={`${THREES_GRID} py-1.5 border-b border-gray-100 dark:border-gray-800`}
      aria-label={`${t.kind}: ${fmtPct(last)}% last season, ${fmtPct(now)}% ${period.when}, league ${fmtPct(t.league_pct)}%`}>
      <div className="min-w-0 text-xs">
        <div className="font-semibold text-gray-700 dark:text-gray-200">{t.kind}</div>
        <div className={`text-[10px] tabular-nums ${FAINT}`}>{games ? (t.attempts[1] / games).toFixed(1) : '–'} a game · {t.made[1]}/{t.attempts[1]}</div>
      </div>
      <span className={`text-right text-xs tabular-nums ${FAINT}`}>{last == null ? '–' : `${last.toFixed(1)}%`}</span>
      <span className={`text-right text-xs font-semibold tabular-nums ${few ? FAINT : 'text-gray-900 dark:text-gray-100'}`} title={few ? `Only ${t.attempts[1]} shots` : undefined}>
        {now == null ? '–' : `${now.toFixed(1)}%`}
        {d != null && Math.abs(d) >= 0.05 && <span className={`ml-0.5 text-[9px] ${d < 0 ? 'text-red-500' : 'text-emerald-500'}`} aria-hidden="true">{d < 0 ? '▼' : '▲'}</span>}
      </span>
      <span className={`text-right text-xs tabular-nums ${FAINT}`}>{fmtPct(t.league_pct)}</span>
      <span className={`text-right text-xs font-semibold tabular-nums ${gap == null || Math.abs(gap) < 0.05 ? MUTED : gap < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
        {gap == null ? '–' : vsLeague(gap)}
      </span>
    </div>
  )
}

/** Threes as catch-and-shoot vs off the dribble: his 3P% last season and now, against the league's, led by one plain sentence. */
export function ThreesByType({ layer, headingClassName }: { layer: ShotLayer; headingClassName: string }) {
  const period = usePeriod()
  if (!layer.threes.some(t => t.attempts[0] + t.attempts[1] > 0)) return null
  const line = threesSummary(layer.threes)
  const h = `text-[10px] font-semibold uppercase tracking-wide text-right ${FAINT}`
  return (
    <div>
      <h3 className={`${headingClassName} inline-flex items-center gap-1`}>
        Threes by type
        <InfoTip title="Threes by type" body={`His 3P% on each kind of three, last season and ${period.when}, and the league's this season. From ESPN's play descriptions: pull-up, step-back, fade or turnaround = off the dribble; the rest = catch-and-shoot. Not NBA tracking data, but close to it when checked.`} />
      </h3>
      {line && <p className="mb-2 text-xs text-gray-700 dark:text-gray-200">{line}</p>}
      <div className={`${THREES_GRID} pb-1 border-b border-gray-200 dark:border-gray-700`}>
        <span />
        <span className={h}>{layer.seasons[0]}</span>
        <span className={h}>{period.season ? layer.seasons[1] : 'Now'}</span>
        <span className={h} title="The league's 3P% on this kind of three, this season">League</span>
        <span className={h}>vs league</span>
      </div>
      {layer.threes.map(t => <ThreeTypeRow key={t.kind} t={t} games={layer.games[1]} />)}
    </div>
  )
}
