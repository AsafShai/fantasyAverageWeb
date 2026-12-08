// Mockup: a new "Shooting Breakdown" card on the player page (Stats tab), between
// Fantasy Value (unchanged) and Stats. Card chrome, fold title and tiles follow the
// existing player-page cards (PlayerFantasyValueCard, PlayerTrendsCard). It describes
// the season so far and doesn't forecast. Sample data only.
import { FoldTitle } from '../../components/FoldTitle'
import InfoTip from '../../components/InfoTip'
import { useSectionOpen } from '../../hooks/useSectionOpen'
import { DeltaPill } from './bits'
import ShotChart from './ShotChart'
import { signed } from './format'
import { NAW, NAW_QUALITY, NAW_THREES, NAW_TILES, NAW_ZONES, SAMPLE_AS_OF } from './sampleData'

type Tile = (typeof NAW_TILES)[number]

/** ±1.5σ around his level for this many attempts: where luck alone puts his season % about 7 times in 8. */
function luckRange(t: Tile): [number, number] {
  const p = t.level / 100
  const half = 1.5 * Math.sqrt((p * (1 - p)) / t.att) * 100
  return [t.level - half, t.level + half]
}

/** His level (tick), the luck range around it (band) and his season % (dot) on one small track. */
function LuckTrack({ t }: { t: Tile }) {
  const [bLo, bHi] = luckRange(t)
  const lo = Math.floor(Math.min(t.season, bLo) - 2)
  const hi = Math.ceil(Math.max(t.season, bHi) + 2)
  const x = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`
  const outside = Math.abs(t.sigma) >= 1.5
  return (
    <div className="mt-3">
      <div className="relative h-5" aria-hidden="true">
        <div className="absolute inset-x-0 top-2 h-1 rounded-full bg-gray-100 dark:bg-gray-800" />
        <div className="absolute top-1.5 h-2 rounded-full bg-gray-200 dark:bg-gray-700" style={{ left: x(bLo), width: `calc(${x(bHi)} - ${x(bLo)})` }} />
        <div className="absolute top-0 h-5 w-0.5 -ml-px rounded bg-gray-500 dark:bg-gray-400" style={{ left: x(t.level) }} title={`His level ${t.level}%`} />
        <div className={`absolute top-0.5 h-4 w-4 -ml-2 rounded-full border-2 border-white dark:border-gray-900 ${outside ? 'bg-gray-900 dark:bg-gray-100' : 'bg-gray-400 dark:bg-gray-500'}`}
          style={{ left: x(t.season) }} title={`Season ${t.season}%`} />
      </div>
      <div className="flex justify-between text-[10px] text-gray-400 dark:text-gray-500 tabular-nums">
        <span>{lo}%</span>
        <span>luck range {bLo.toFixed(1)}–{bHi.toFixed(1)}%</span>
        <span>{hi}%</span>
      </div>
    </div>
  )
}

function BreakdownTile({ t }: { t: Tile }) {
  const gap = t.season - t.level
  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-3 py-2.5">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{t.stat}</span>
      <div className="mt-1 flex items-baseline gap-2 tabular-nums">
        <span className="text-2xl font-bold text-gray-900 dark:text-gray-100">{t.season.toFixed(1)}%</span>
        <span className="text-sm text-gray-500 dark:text-gray-400">his level {t.level.toFixed(1)}%</span>
      </div>
      <div className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
        {t.made}/{t.att} · {signed(gap, 1)} pts · {signed(t.sigma, 1)}σ · {Math.abs(t.sigma) >= 1.5 ? 'more than luck usually explains' : 'within what luck explains'}
      </div>
      <LuckTrack t={t} />
    </div>
  )
}

const pct = ([m, a]: readonly [number, number]) => `${((m / a) * 100).toFixed(1)}%`

function LedgerRow({ label, last, now, tip, strong, sub }: { label: string; last: string; now: string; tip?: string; strong?: boolean; sub?: string }) {
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_4.5rem_1rem_4.5rem] items-center gap-1 py-1.5 border-b border-gray-100 dark:border-gray-800 text-sm ${strong ? 'font-semibold' : ''}`}>
      <span className="text-gray-700 dark:text-gray-200">
        <span className="inline-flex items-center gap-1">{label}{tip && <InfoTip title={label} body={tip} />}</span>
        {sub && <span className="block text-[11px] font-normal text-gray-500 dark:text-gray-400 tabular-nums">{sub}</span>}
      </span>
      <span className="text-right tabular-nums text-gray-500 dark:text-gray-400">{last}</span>
      <span className="text-center text-gray-300 dark:text-gray-600">→</span>
      <span className="text-right tabular-nums text-gray-900 dark:text-gray-100">{now}</span>
    </div>
  )
}

function ZoneRow({ z }: { z: (typeof NAW_ZONES)[number] }) {
  const max = 42
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)_7.5rem] items-center gap-3 py-1.5 border-b border-gray-100 dark:border-gray-800">
      <div className="text-xs">
        <div className="font-semibold text-gray-700 dark:text-gray-200">{z.zone}</div>
        {z.sub && <div className="text-[10px] text-gray-400 dark:text-gray-500">{z.sub}</div>}
      </div>
      <div className="space-y-1" aria-label={`${z.zone} share of shots ${z.share[0]}% to ${z.share[1]}%`}>
        <div className="flex items-center gap-2">
          <div className="h-2 rounded-sm bg-gray-300 dark:bg-gray-600" style={{ width: `${(z.share[0] / max) * 100}%` }} />
          <span className="text-[10px] tabular-nums text-gray-400 dark:text-gray-500">{z.share[0]}%</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-2 rounded-sm bg-blue-500" style={{ width: `${(z.share[1] / max) * 100}%` }} />
          <span className="text-[10px] tabular-nums text-gray-600 dark:text-gray-300">{z.share[1]}%</span>
        </div>
      </div>
      <div className="text-right text-xs tabular-nums">
        <div className="text-gray-400 dark:text-gray-500">{z.fg[0]}% → <span className="text-gray-900 dark:text-gray-100 font-semibold">{z.fg[1]}%</span></div>
        <div className="mt-0.5"><DeltaPill value={z.fg[1] - z.fg[0]} unit="" /></div>
      </div>
    </div>
  )
}

export default function ShootingBreakdownCard() {
  const [open, toggle] = useSectionOpen('mock-shooting-breakdown')
  const fg = NAW_TILES[0]
  const q = NAW_QUALITY
  const diet = q.dietOnlyFg - q.fgLast
  const accuracy = q.fgNow - q.dietOnlyFg
  const drop = Math.abs(q.fgNow - q.fgLast)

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
        <div className="mb-5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-4 py-3">
          <div className="font-semibold text-gray-900 dark:text-gray-100">Same shots, fewer makes.</div>
          <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">
            His FG% is {fg.season}% against his level of {fg.level}% ({signed(fg.season - fg.level, 1)} pts, {signed(fg.sigma, 1)}σ): more than luck
            usually explains on {fg.att} shots. His shots are as good as last season's (expected eFG {q.xefg[0]}% → {q.xefg[1]}%); the drop is in
            making them (shot-making {signed(q.shotMaking[0], 1)} → {signed(q.shotMaking[1], 1)}).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-2">
          {NAW_TILES.map(t => <BreakdownTile key={t.stat} t={t} />)}
        </div>
        <p className="mb-6 text-[11px] text-gray-500 dark:text-gray-400">
          Dot: season to date. Tick: his level (his last two seasons; for FG%, their 2P% and 3P% on this season's mix of twos and threes).
          Band: where luck alone would put his season % about 7 times in 8 if he were shooting at his level, for this many attempts.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
          <div>
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-1">Shot quality vs shot-making</h3>
            <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_1rem_4.5rem] gap-1 text-[10px] uppercase tracking-wide text-gray-400 dark:text-gray-500">
              <span />
              <span className="text-right">{q.lastSeason}</span>
              <span />
              <span className="text-right">{q.thisSeason}</span>
            </div>
            <LedgerRow label="Expected eFG%" last={`${q.xefg[0]}%`} now={`${q.xefg[1]}%`}
              tip="What a league-average shooter makes on his shots: the league's make rate for the same zone and distance over the last two seasons, from ESPN play-by-play. It does not see defenders or whether the shot came off the dribble." />
            <LedgerRow label="Actual eFG%" last={`${q.efg[0]}%`} now={`${q.efg[1]}%`} />
            <LedgerRow label="Shot-making" last={signed(q.shotMaking[0], 1)} now={signed(q.shotMaking[1], 1)} strong
              tip="Actual eFG% minus expected eFG%. Settles slowly, so most of a gap this size is expected to fade." />

            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mt-5 mb-2">His FG% drop, split ({q.fgLast}% → {q.fgNow}%)</h3>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800" aria-hidden="true">
              <div className="bg-amber-400" style={{ width: `${(Math.abs(diet) / drop) * 100}%` }} />
              <div className="bg-red-500/80" style={{ width: `${(Math.abs(accuracy) / drop) * 100}%` }} />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600 dark:text-gray-300 tabular-nums">
              <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-amber-400 align-[-1px]" />Shot diet {signed(diet, 1)} pts</span>
              <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-red-500/80 align-[-1px]" />Accuracy {signed(accuracy, 1)} pts</span>
            </div>
            <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">
              Diet = this season's zone mix at last season's zone accuracy ({q.dietOnlyFg}%). In FG% terms more threes cost a little;
              in eFG terms they help. Fantasy scores FG%, so this split is the one that counts.
            </p>

            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mt-5 mb-1 inline-flex items-center gap-1">
              Threes by type
              <InfoTip title="Threes by type" body="From ESPN's play text: threes described as pull-up, step-back or fade count as off the dribble, the rest as catch-and-shoot. It is not NBA tracking. Checked against NBA tracking for this player in both seasons: within 0.1 attempts a game and about 1 point of 3P%." />
            </h3>
            <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_1rem_4.5rem] gap-1 text-[10px] uppercase tracking-wide text-gray-400 dark:text-gray-500">
              <span />
              <span className="text-right">{q.lastSeason}</span>
              <span />
              <span className="text-right">{q.thisSeason}</span>
            </div>
            {NAW_THREES.map(t => (
              <LedgerRow key={t.kind} label={t.kind}
                last={pct(t.last)} now={pct(t.now)}
                sub={`${t.now[0]}/${t.now[1]} · ${(t.now[1] / NAW.gp).toFixed(1)} a game · league ${t.league}%`} />
            ))}
            <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">
              The 3P% drop is all in catch-and-shoot threes, the open looks he lived on last season. His threes off the dribble are where they were.
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-1">Where he shoots, {q.thisSeason}</h3>
            <ShotChart />
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mt-5 mb-1">Shot diet vs last season</h3>
            <div className="flex gap-4 text-[11px] text-gray-500 dark:text-gray-400 mb-1">
              <span><i className="mr-1.5 inline-block h-2 w-3 rounded-sm bg-gray-300 dark:bg-gray-600 align-[0px]" />{q.lastSeason} share of FGA</span>
              <span><i className="mr-1.5 inline-block h-2 w-3 rounded-sm bg-blue-500 align-[0px]" />{q.thisSeason}</span>
              <span className="ml-auto">FG% by zone</span>
            </div>
            {NAW_ZONES.map(z => <ZoneRow key={z.zone} z={z} />)}
            <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">
              Colder in every zone but long mid, including the easiest ones (rim, corner 3). The mix barely moved.
            </p>
          </div>
        </div>

        <p className="mt-5 text-[11px] text-gray-400 dark:text-gray-500">
          Zones, shot chart and expected eFG%: ESPN play-by-play, synced nightly. Made/attempted: our box scores. This card describes the
          season so far; it doesn't forecast. Sample data, {SAMPLE_AS_OF}.
        </p>
      </>)}
    </section>
  )
}
