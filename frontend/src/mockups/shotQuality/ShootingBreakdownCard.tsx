// Mockup: a new "Shooting Breakdown" card on the player page (Stats tab), between
// Fantasy Value (unchanged) and Stats. Card chrome, fold title and tiles follow the
// existing player-page cards (PlayerFantasyValueCard, PlayerTrendsCard). It describes
// the season so far and doesn't forecast. Pictures and plain words first; σ and the
// definitions sit in small print and tooltips. Baseline is the site's Baseline, with the
// board's two choices. Sample data only.
import { Fragment, useState } from 'react'
import { FoldTitle } from '../../components/FoldTitle'
import InfoTip from '../../components/InfoTip'
import { useSectionOpen } from '../../hooks/useSectionOpen'
import { RangeLegend, RangeStrip } from './bits'
import ShotChart from './ShotChart'
import { luckSigma, signed, verdict } from './format'
import { BASELINE_CHOICES, NAW, NAW_GAMES, NAW_QUALITY, NAW_THREES, NAW_TILES, NAW_ZONE_TYPES, NAW_ZONES, SAMPLE_AS_OF, type ZoneKey } from './sampleData'

type Tile = (typeof NAW_TILES)[number]

export const NORMAL_RANGE_TIP =
  'Baseline: what he shot before this season (made ÷ attempted). Normal range: where his season % lands about 7 times in 8 ' +
  'from luck alone if he still shot his Baseline, for this many attempts (±1.5 standard deviations, σ).'

/** ±1.5σ around the Baseline for this many attempts. */
function normalRange(base: number, att: number): [number, number] {
  const p = base / 100
  const half = 1.5 * Math.sqrt((p * (1 - p)) / att) * 100
  return [base - half, base + half]
}

const TILE_BOX = 'rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-3 py-2.5'

/** One shooting stat: season % against the Baseline, with the normal range drawn around it. */
export function BreakdownTile({ t, choice, className = TILE_BOX }: { t: Tile; choice: number; className?: string }) {
  const base = t.base[choice]
  const sigma = luckSigma(t.season, base, t.att)
  const [bLo, bHi] = normalRange(base, t.att)
  const min = Math.floor(Math.min(t.season, bLo) - 2)
  const max = Math.ceil(Math.max(t.season, bHi) + 2)
  const outside = Math.abs(sigma) >= 1.5
  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{t.stat}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${outside ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900' : 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`}>
          {verdict(sigma)}
        </span>
      </div>
      <div className="mt-1 flex items-baseline gap-2 tabular-nums">
        <span className="text-2xl font-bold text-gray-900 dark:text-gray-100">{t.season.toFixed(1)}%</span>
        <span className="text-sm text-gray-500 dark:text-gray-400">baseline {base.toFixed(1)}%</span>
      </div>
      <RangeStrip className="mt-2 h-5" min={min} max={max} bandLo={bLo} bandHi={bHi} baseline={base} value={t.season} outside={outside} />
      <div className="mt-0.5 flex justify-between text-[10px] text-gray-400 dark:text-gray-500 tabular-nums">
        <span>{min}%</span>
        <span>{t.made}/{t.att} · {signed(sigma, 1)}σ</span>
        <span>{max}%</span>
      </div>
    </div>
  )
}

function SummaryChip({ label, from, to, note, tip, className = 'rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2' }: {
  label: string; from: string; to: string; note: string; tip: string; className?: string
}) {
  return (
    <div className={className}>
      <div className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
        {label}<InfoTip title={label} body={tip} />
      </div>
      <div className="tabular-nums text-sm text-gray-500 dark:text-gray-400">
        {from} → <span className="text-lg font-bold text-gray-900 dark:text-gray-100">{to}</span>
        <span className="ml-2 text-xs font-semibold text-gray-700 dark:text-gray-200">{note}</span>
      </div>
    </div>
  )
}

const pctOf = ([m, a]: readonly [number, number]) => (m / a) * 100

/** Last season (grey) and this season (blue) as bars on one scale, with the league's 3P% as a tick. */
export function ThreeTypeRow({ t }: { t: (typeof NAW_THREES)[number] }) {
  const lo = 20
  const hi = 50
  const w = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`
  const last = pctOf(t.last)
  const now = pctOf(t.now)
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 py-1.5 border-b border-gray-100 dark:border-gray-800">
      <div className="text-xs">
        <div className="font-semibold text-gray-700 dark:text-gray-200">{t.kind}</div>
        <div className="text-[10px] text-gray-400 dark:text-gray-500 tabular-nums">{(t.now[1] / NAW.gp).toFixed(1)} a game · {t.now[0]}/{t.now[1]}</div>
      </div>
      <div className="relative space-y-1" aria-label={`${t.kind}: ${last.toFixed(1)}% last season, ${now.toFixed(1)}% this season, league ${t.league}%`}>
        <div className="flex items-center gap-2">
          <div className="h-2 rounded-sm bg-gray-300 dark:bg-gray-600" style={{ width: w(last) }} />
          <span className="text-[10px] tabular-nums text-gray-400 dark:text-gray-500">{last.toFixed(1)}%</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-2 rounded-sm bg-blue-500" style={{ width: w(now) }} />
          <span className="text-[10px] font-semibold tabular-nums text-gray-700 dark:text-gray-200">{now.toFixed(1)}%</span>
        </div>
        <div className="absolute -top-0.5 -bottom-0.5 w-0.5 -ml-px rounded bg-gray-500/70 dark:bg-gray-400/70" style={{ left: w(t.league) }} />
      </div>
    </div>
  )
}

const ZONE_GRID = 'grid grid-cols-[4.5rem_minmax(0,1fr)_3.25rem_4.25rem_2.5rem] sm:grid-cols-[6rem_minmax(0,1fr)_3.5rem_4.5rem_3rem] gap-x-2 sm:gap-x-3 items-center'

/** Column names for the area list: where he shoots (share), how well (FG%), how many go in. */
function ZoneHeader() {
  const h = 'text-[10px] font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500 whitespace-nowrap'
  return (
    <div className={`${ZONE_GRID} px-1 pb-1 border-b border-gray-200 dark:border-gray-700`}>
      <span />
      <span className={h}><span className="sm:hidden">Share</span><span className="hidden sm:inline">Share of shots</span></span>
      <span className={`${h} text-right`}>FG%</span>
      <span className={`${h} text-right`}>Made/att</span>
      <span className={`${h} text-right`} title="Makes a game in this area">A game</span>
    </div>
  )
}

const FEW = 10 // this season's attempts under this: the type's FG% is drawn faded

/** One shot type inside the open area, same columns as the area rows: share of the area's shots, FG%, made/att, a game. */
function TypeRow({ t, areaAtt }: { t: (typeof NAW_ZONE_TYPES)[ZoneKey][number]; areaAtt: readonly [number, number] }) {
  return (
    <div className={`${ZONE_GRID} gap-y-0.5 px-1 py-1 border-t border-blue-100/70 dark:border-blue-900/40 first:border-t-0`}>
      <span className="row-span-2 pl-2 text-[11px] font-medium text-gray-600 dark:text-gray-300">{t.kind}</span>
      {([0, 1] as const).map(i => {
        const now = i === 1
        const few = now && t.att[1] < FEW
        const num = now ? `font-semibold ${few ? 'text-gray-400 dark:text-gray-500' : 'text-gray-900 dark:text-gray-100'}` : 'text-gray-400 dark:text-gray-500'
        const share = (t.att[i] / areaAtt[i]) * 100
        return (
          <Fragment key={i}>
            <span className="flex items-center gap-2 min-w-0">
              <span className={`block h-1.5 shrink-0 rounded-sm ${now ? 'bg-blue-400' : 'bg-gray-300 dark:bg-gray-600'}`} style={{ width: `${Math.max(1.5, share * 0.7)}%` }} />
              <span className={`text-[10px] tabular-nums ${now ? 'text-gray-600 dark:text-gray-300' : 'text-gray-400 dark:text-gray-500'}`}>{share.toFixed(0)}%</span>
            </span>
            <span className={`text-right text-[11px] tabular-nums ${num}`} title={few ? `Only ${t.att[1]} shots` : undefined}>{t.att[i] ? ((t.made[i] / t.att[i]) * 100).toFixed(1) : '–'}</span>
            <span className={`text-right text-[11px] tabular-nums ${num}`}>{t.made[i]}/{t.att[i]}</span>
            <span className={`text-right text-[11px] tabular-nums ${num}`}>{(t.made[i] / NAW_GAMES[i]).toFixed(1)}</span>
          </Fragment>
        )
      })}
    </div>
  )
}

/** One area, two lines: last season (grey) over this season (blue), the numbers lined up under each other.
 *  The row is a button: it highlights the area on the shot chart above and opens its shot types (click again to close). */
function ZoneRow({ z, on, onPick }: { z: (typeof NAW_ZONES)[number]; on: boolean; onPick: () => void }) {
  const max = 42
  const d = z.fg[1] - z.fg[0]
  const line = (i: 0 | 1) => {
    const now = i === 1
    const num = now ? 'text-gray-900 dark:text-gray-100 font-semibold' : 'text-gray-400 dark:text-gray-500'
    return (
      <Fragment key={i}>
        <span className="flex items-center gap-2 min-w-0">
          <span className={`block h-2 rounded-sm ${now ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-600'}`} style={{ width: `${(z.share[i] / max) * 100}%` }} />
          <span className={`text-[10px] tabular-nums ${now ? 'text-gray-600 dark:text-gray-300' : 'text-gray-400 dark:text-gray-500'}`}>{z.share[i]}%</span>
        </span>
        <span className={`text-right text-xs tabular-nums whitespace-nowrap ${num}`}>
          {z.fg[i].toFixed(1)}
          {now && <span className={`ml-0.5 text-[10px] ${d >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{d >= 0 ? '▲' : '▼'}</span>}
        </span>
        <span className={`text-right text-xs tabular-nums ${num}`}>{z.made[i]}/{z.att[i]}</span>
        <span className={`text-right text-xs tabular-nums ${num}`}>{(z.made[i] / NAW_GAMES[i]).toFixed(1)}</span>
      </Fragment>
    )
  }
  return (
    <>
    <button type="button" onClick={onPick} aria-expanded={on} aria-controls={`zone-types-${z.key}`}
      className={`${ZONE_GRID} w-full gap-y-0.5 py-1.5 px-1 text-left rounded-md border-b border-gray-100 dark:border-gray-800 ${
        on ? 'bg-blue-50 dark:bg-blue-900/25 ring-1 ring-blue-300 dark:ring-blue-700' : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'}`}
      aria-label={`${z.zone}: share of shots ${z.share[0]}% to ${z.share[1]}%, FG% ${z.fg[0]} to ${z.fg[1]}, made ${z.made[0]} of ${z.att[0]} then ${z.made[1]} of ${z.att[1]}. Shot types, and highlight on the shot chart`}>
      <span className="row-span-2 text-xs">
        <span className={`flex items-center gap-1 font-semibold ${on ? 'text-blue-700 dark:text-blue-300' : 'text-gray-700 dark:text-gray-200'}`}>
          <svg viewBox="0 0 8 10" aria-hidden="true" className={`h-2.5 w-2 shrink-0 transition-transform ${on ? 'rotate-90' : ''}`}><path d="M1 1 L6 5 L1 9" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
          {z.zone}
        </span>
        {z.sub && <span className="block pl-3 text-[10px] text-gray-400 dark:text-gray-500">{z.sub}</span>}
      </span>
      {line(0)}
      {line(1)}
    </button>
    {on && (
      <div id={`zone-types-${z.key}`} className="mb-1 rounded-b-md bg-blue-50/60 dark:bg-blue-900/15 pb-1">
        <div className={`${ZONE_GRID} px-1 pt-1.5 pb-0.5`}>
          <span className="col-span-2 pl-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">Shot types<span className="hidden sm:inline"> · share of this area</span></span>
        </div>
        {NAW_ZONE_TYPES[z.key].map(t => <TypeRow key={t.kind} t={t} areaAtt={z.att} />)}
        <p className="px-3 pt-1 text-[10px] text-gray-400 dark:text-gray-500">From ESPN's play descriptions. Faded: under {FEW} shots this season.</p>
      </div>
    )}
    </>
  )
}

/** Two-season legend: grey = last season, blue = this season. */
export function SeasonKey({ extra }: { extra?: string }) {
  const q = NAW_QUALITY
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400 mb-1">
      <span><i className="mr-1.5 inline-block h-2 w-3 rounded-sm bg-gray-300 dark:bg-gray-600 align-[0px]" />{q.lastSeason}</span>
      <span><i className="mr-1.5 inline-block h-2 w-3 rounded-sm bg-blue-500 align-[0px]" />{q.thisSeason}</span>
      {extra && <span className="ml-auto">{extra}</span>}
    </div>
  )
}

/** The area list: header, one button per area (highlights it on the chart and opens its shot types). */
export function ZoneList({ zone, onPick }: { zone: ZoneKey | null; onPick: (k: ZoneKey | null) => void }) {
  return (
    <>
      <SeasonKey extra={`${NAW_GAMES[0]} and ${NAW_GAMES[1]} games`} />
      <ZoneHeader />
      {NAW_ZONES.map(z => <ZoneRow key={z.key} z={z} on={zone === z.key} onPick={() => onPick(zone === z.key ? null : z.key)} />)}
    </>
  )
}

/** The headline and the two chips: shot quality (expected eFG%) and shot-making (actual minus expected). */
export function QualitySummary({ chipClassName }: { chipClassName?: string }) {
  const q = NAW_QUALITY
  const quality = q.xefg[1] - q.xefg[0]
  return (
    <>
      <SummaryChip className={chipClassName} label="Shot quality" from={`${q.xefg[0]}%`} to={`${q.xefg[1]}%`} note={Math.abs(quality) < 1 ? '= same' : quality > 0 ? '▲ easier' : '▼ harder'}
        tip="Expected eFG%: what a league-average shooter makes on his shots, by zone and distance (ESPN play-by-play, last two seasons). It doesn't see defenders." />
      <SummaryChip className={chipClassName} label="Shot-making" from={signed(q.shotMaking[0], 1)} to={signed(q.shotMaking[1], 1)} note={`▼ ${signed(q.shotMakingSigma, 1)}σ`}
        tip="Actual eFG% minus expected eFG%: how much better or worse than average he finishes the same shots." />
    </>
  )
}

/** FG% last season → this season, split into shot diet (where he shoots) and accuracy (how well). */
export function DropSplit({ headingClassName }: { headingClassName: string }) {
  const q = NAW_QUALITY
  const diet = q.dietOnlyFg - q.fgLast
  const accuracy = q.fgNow - q.dietOnlyFg
  const drop = Math.abs(q.fgNow - q.fgLast)
  return (
    <div>
      <h3 className={`${headingClassName} inline-flex items-center gap-1`}>
        FG% {q.fgLast}% → {q.fgNow}%: where the drop came from
        <InfoTip title="Shot diet vs accuracy" body={`Shot diet: this season's zone mix at last season's zone accuracy (${q.dietOnlyFg}%). Accuracy: the rest. In FG% terms more threes cost a little; fantasy scores FG%, so this is the split that counts.`} />
      </h3>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800" aria-hidden="true">
        <div className="bg-amber-400" style={{ width: `${(Math.abs(diet) / drop) * 100}%` }} />
        <div className="bg-red-500/80" style={{ width: `${(Math.abs(accuracy) / drop) * 100}%` }} />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600 dark:text-gray-300 tabular-nums">
        <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-amber-400 align-[-1px]" />Shot diet {signed(diet, 1)} pts</span>
        <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-red-500/80 align-[-1px]" />Accuracy {signed(accuracy, 1)} pts</span>
      </div>
    </div>
  )
}

/** Threes as catch-and-shoot vs off the dribble, both seasons, with the league's 3P% as a tick. */
export function ThreesByType({ headingClassName }: { headingClassName: string }) {
  return (
    <div>
      <h3 className={`${headingClassName} inline-flex items-center gap-1`}>
        Threes by type
        <InfoTip title="Threes by type" body="From ESPN's play descriptions: pull-up, step-back or fade = off the dribble; the rest = catch-and-shoot. Not NBA tracking; checked against it for this player in both seasons (within 0.1 attempts a game and about 1 point of 3P%)." />
      </h3>
      <SeasonKey extra="tick = league 3P%" />
      {NAW_THREES.map(t => <ThreeTypeRow key={t.kind} t={t} />)}
    </div>
  )
}

/** The Baseline switch: the board's two choices. */
export function BaselineSwitch({ choice, onChange }: { choice: number; onChange: (i: number) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-gray-500 dark:text-gray-400">Baseline</span>
      <div className="flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-xs">
        {BASELINE_CHOICES.map((c, i) => (
          <button key={c} type="button" onClick={() => onChange(i)} aria-pressed={choice === i}
            className={`px-2.5 py-1 ${choice === i ? 'bg-blue-600 text-white' : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}>{c}</button>
        ))}
      </div>
    </div>
  )
}

export default function ShootingBreakdownCard() {
  const [open, toggle] = useSectionOpen('mock-shooting-breakdown')
  const [choice, setChoice] = useState(0)
  const [zone, setZone] = useState<ZoneKey | null>(null)
  const q = NAW_QUALITY
  const h3 = 'text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2'

  return (
    <section aria-labelledby="mock-breakdown-heading" className="mb-6 bg-white dark:bg-gray-900 rounded-lg shadow border border-gray-200 dark:border-gray-700 p-4 sm:p-6">
      <div className={`flex flex-wrap items-center justify-between gap-2 ${open ? 'mb-4' : ''}`}>
        <h2 id="mock-breakdown-heading" className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100">
          <FoldTitle open={open} onToggle={toggle}>
            Shooting Breakdown <span className="text-base font-normal text-gray-500 dark:text-gray-400">· season to date</span>
          </FoldTitle>
        </h2>
        {open && <span className="text-sm text-blue-600 dark:text-blue-400">Shooting board →</span>}
      </div>

      {open && (<>
        <div className="mb-5 flex flex-wrap items-stretch gap-3">
          <div className="flex items-center pr-2 text-lg font-bold text-gray-900 dark:text-gray-100">Same shots, fewer makes.</div>
          <QualitySummary />
        </div>

        <div className="mb-2"><BaselineSwitch choice={choice} onChange={setChoice} /></div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-2">
          {NAW_TILES.map(t => <BreakdownTile key={t.stat} t={t} choice={choice} />)}
        </div>
        <div className="mb-6">
          <RangeLegend tip={<InfoTip title="Baseline and normal range" body={NORMAL_RANGE_TIP} />} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
          <div className="space-y-6">
            <DropSplit headingClassName={h3} />
            <ThreesByType headingClassName="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-1" />
          </div>

          <div>
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-1">Where he shoots, {q.thisSeason}</h3>
            <ShotChart selected={zone} onSelect={setZone} />
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mt-5 mb-1">Shot diet vs last season</h3>
            <ZoneList zone={zone} onPick={setZone} />
          </div>
        </div>

        <p className="mt-5 text-[11px] text-gray-400 dark:text-gray-500">
          Season so far, no forecast. Shots: ESPN play-by-play; makes and attempts: our box scores. Sample data, {SAMPLE_AS_OF}.
        </p>
      </>)}
    </section>
  )
}
