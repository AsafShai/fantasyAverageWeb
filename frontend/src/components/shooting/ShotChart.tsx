// Half-court shot chart for the Shooting tab. Areas are tinted by the player's FG%
// against the league's in the same area this season; dots are his shots this season
// (filled = made). Coordinates are ESPN's play-by-play feet (basket at x 25, y 1).
// One area can be selected (here or in the area list): the rest of the court fades
// and the area gets an outline.
import type { ShotZoneKey, ShotZoneLine } from '../../types/api'
import { ZONES, pctOf } from './format'
import { usePeriod } from './period'

type ZoneKey = ShotZoneKey

const BASKET_Y = 5.25 // real court: hoop centre 5.25 ft from the baseline
const ARC_R = 23.75
const CORNER_X = 3
const BREAK_Y = BASKET_Y + Math.sqrt(ARC_R ** 2 - (25 - CORNER_X) ** 2) // ≈ 14.2 ft
const DEPTH = 32 // ft of court shown
const S = 10 // svg units per ft
const RIM_R = 4 // drawn rings; ESPN gives whole feet, so "≤ 3 ft" is anything under 4
const SHORT_R = 14

const px = (ft: number) => ft * S
/** ESPN y is measured from the hoop (≈ 1); move it to baseline feet and clamp shots behind the board. */
const courtY = (espnY: number) => Math.max(0.4, espnY - 1 + BASKET_Y)

/** Inside the three-point line: up the corner lines, then the arc. */
const insideArc = [
  `M${px(CORNER_X)} 0`, `L${px(CORNER_X)} ${px(BREAK_Y)}`,
  `A${px(ARC_R)} ${px(ARC_R)} 0 0 0 ${px(50 - CORNER_X)} ${px(BREAK_Y)}`,
  `L${px(50 - CORNER_X)} 0`, 'Z',
].join(' ')
const ring = (r: number) =>
  `M${px(25 - r)} ${px(BASKET_Y)} a${px(r)} ${px(r)} 0 1 0 ${px(2 * r)} 0 a${px(r)} ${px(r)} 0 1 0 ${-px(2 * r)} 0 Z`
const court = `M0 0 H${px(50)} V${px(DEPTH)} H0 Z`
const corners = `M0 0 H${px(CORNER_X)} V${px(BREAK_Y)} H0 Z M${px(50 - CORNER_X)} 0 H${px(50)} V${px(BREAK_Y)} H${px(50 - CORNER_X)} Z`

/** Each area as one path, holes cut with the even-odd rule. Court + area (even-odd) = everything else. */
const SHAPE: Record<ZoneKey, string> = {
  rim: ring(RIM_R),
  smr: `${ring(SHORT_R)} ${ring(RIM_R)}`,
  lmr: `${insideArc} ${ring(SHORT_R)}`,
  c3: corners,
  ab3: `${court} ${insideArc} ${corners}`,
}

/** Shot-chart convention: red = hot (above league FG% in the zone), blue = cold, grey near even. */
function tint(diff: number): string {
  if (diff <= -6) return 'fill-blue-200 dark:fill-blue-900/60'
  if (diff <= -2) return 'fill-blue-100 dark:fill-blue-950/60'
  if (diff < 2) return 'fill-gray-100 dark:fill-gray-800'
  if (diff < 6) return 'fill-red-100 dark:fill-red-950/60'
  return 'fill-red-200 dark:fill-red-900/60'
}

const ORDER: ZoneKey[] = ['rim', 'smr', 'lmr', 'c3', 'ab3']

export default function ShotChart({ zones, points, selected, onSelect, idPrefix = 'sq' }: {
  zones: ShotZoneLine[]
  /** this season's (or the time frame's) shots, [x, y, made, three] */
  points: number[][]
  selected: ZoneKey | null
  onSelect: (k: ZoneKey | null) => void
  idPrefix?: string
}) {
  const period = usePeriod()
  const z = Object.fromEntries(zones.map(r => [r.key, r])) as Record<ZoneKey, ShotZoneLine | undefined>
  const fgNow = (k: ZoneKey) => (z[k] ? pctOf(z[k].made[1], z[k].attempts[1]) : null)
  const diff = (k: ZoneKey) => {
    const fg = fgNow(k)
    const lg = z[k]?.league_pct
    return fg == null || lg == null ? 0 : fg - lg
  }
  const label = (k: ZoneKey) => { const fg = fgNow(k); return fg == null ? '–' : `${fg.toFixed(0)}%` }
  const sub = (k: ZoneKey) => (z[k] ? `${z[k].made[1]}/${z[k].attempts[1]}` : '0/0')
  const fade = (k: ZoneKey) => (selected && selected !== k ? 0.3 : 1)
  const lineCls = 'fill-none stroke-gray-400/80 dark:stroke-gray-500'
  const textCls = 'fill-gray-900 dark:fill-gray-50 text-[19px] font-bold'
  const subCls = 'fill-gray-600 dark:fill-gray-300 text-[13px] font-medium'
  // corner threes by side (ESPN x < 25 = left on this frame)
  const corner = (left: boolean) => {
    const c = points.filter(([x, y, , three]) => three && y <= 8 && (x < 25) === left)
    return [c.filter(p => p[2]).length, c.length] as const
  }
  const [cl, cr] = [corner(true), corner(false)]
  const cornerPct = ([m, a]: readonly [number, number]) => (a ? `${Math.round((m / a) * 100)}%` : '–')
  const sel = selected && z[selected] ? z[selected] : null
  const selFg = selected ? fgNow(selected) : null
  const clip = `${idPrefix}-court`

  return (
    <figure className="m-0">
      {/* which area is highlighted, in words; fixed height so the chart doesn't jump */}
      <div className="mb-1 flex min-h-[1.75rem] flex-wrap items-center gap-x-2 text-xs" aria-live="polite">
        {sel ? (
          <>
            <span className="font-semibold text-blue-700 dark:text-blue-300">{ZONES[sel.key].name}{ZONES[sel.key].sub && <span className="font-normal text-gray-500 dark:text-gray-400"> ({ZONES[sel.key].sub})</span>}</span>
            <span className="tabular-nums text-gray-700 dark:text-gray-200">{selFg == null ? '–' : `${selFg.toFixed(1)}%`} · {sel.made[1]}/{sel.attempts[1]}</span>
            {sel.league_pct != null && <span className="tabular-nums text-gray-500 dark:text-gray-400">league {sel.league_pct.toFixed(1)}%</span>}
            <button type="button" onClick={() => onSelect(null)} aria-label="Clear the highlight"
              className="ml-auto rounded px-2 py-1 text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100">
              ✕ Show all
            </button>
          </>
        ) : (
          <span className="text-gray-400 dark:text-gray-500">Click an area, here or in the list, to highlight it and see its shot types.</span>
        )}
      </div>
      <svg viewBox={`-70 -4 640 ${px(DEPTH) + 8}`} className="w-full h-auto" role="img"
        aria-label={`Shot chart, ${points.length} shots ${period.when}, areas shaded by FG% against the league${sel ? `; ${ZONES[sel.key].name} highlighted` : ''}`}>
        <defs>
          <clipPath id={clip}><rect x="0" y="0" width={px(50)} height={px(DEPTH)} /></clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          <rect x="0" y="0" width={px(50)} height={px(DEPTH)} className={tint(diff('ab3'))} />
          <rect x="0" y="0" width={px(CORNER_X)} height={px(BREAK_Y)} className={tint(diff('c3'))} />
          <rect x={px(50 - CORNER_X)} y="0" width={px(CORNER_X)} height={px(BREAK_Y)} className={tint(diff('c3'))} />
          <path d={insideArc} className={tint(diff('lmr'))} />
          <circle cx={px(25)} cy={px(BASKET_Y)} r={px(SHORT_R)} className={tint(diff('smr'))} />
          <circle cx={px(25)} cy={px(BASKET_Y)} r={px(RIM_R)} className={tint(diff('rim'))} />
          {/* lines: three-point line, zone rings, paint, hoop */}
          <path d={insideArc} className={lineCls} strokeWidth="2" />
          <circle cx={px(25)} cy={px(BASKET_Y)} r={px(SHORT_R)} className={lineCls} strokeDasharray="4 4" />
          <circle cx={px(25)} cy={px(BASKET_Y)} r={px(RIM_R)} className={lineCls} strokeDasharray="4 4" />
          <rect x={px(17)} y="0" width={px(16)} height={px(19)} className={lineCls} strokeWidth="1" opacity="0.5" />
          <line x1={px(22)} y1={px(4)} x2={px(28)} y2={px(4)} className="stroke-gray-500" strokeWidth="2" />
          <circle cx={px(25)} cy={px(BASKET_Y)} r={px(0.75)} className="fill-none stroke-orange-500" strokeWidth="2" />
          {points.map(([x, y, made], i) => made
            ? <circle key={i} cx={px(x)} cy={px(courtY(y))} r="4" className="fill-gray-800/70 dark:fill-gray-100/80" />
            : <circle key={i} cx={px(x)} cy={px(courtY(y))} r="3.5" className="fill-none stroke-gray-500/70 dark:stroke-gray-400/70" strokeWidth="1.2" />)}

          {/* highlight: fade everything but the area, then outline it */}
          {selected && (
            <>
              <path d={`${court} ${SHAPE[selected]}`} fillRule="evenodd" className="fill-white/75 dark:fill-gray-900/75" />
              <path d={SHAPE[selected]} fillRule="evenodd" className="fill-none stroke-blue-600 dark:stroke-blue-400" strokeWidth="3" />
            </>
          )}

          {/* click targets, one per area (the list under the chart is the keyboard way in) */}
          <g aria-hidden="true">
            {ORDER.map(k => (
              <path key={k} d={SHAPE[k]} fillRule="evenodd" onClick={() => onSelect(selected === k ? null : k)}
                className="cursor-pointer fill-transparent hover:fill-black/5 dark:hover:fill-white/5">
                <title>{ZONES[k].name}</title>
              </path>
            ))}
          </g>
        </g>
        <rect x="0" y="0" width={px(50)} height={px(DEPTH)} className="fill-none stroke-gray-300 dark:stroke-gray-600" />

        {/* zone labels: his FG% this season, then makes/attempts */}
        <g textAnchor="middle" pointerEvents="none" style={{ paintOrder: 'stroke' }} className="stroke-white/90 dark:stroke-gray-900/90" strokeWidth="4">
          <text x={px(25)} y={px(BASKET_Y + 3.1)} className={textCls} opacity={fade('rim')}>{label('rim')}</text>
          <g opacity={fade('smr')}>
            <text x={px(25)} y={px(BASKET_Y + 9.5)} className={textCls}>{label('smr')}</text>
            <text x={px(25)} y={px(BASKET_Y + 11.3)} className={subCls}>{sub('smr')}</text>
          </g>
          <g opacity={fade('lmr')}>
            <text x={px(25)} y={px(BASKET_Y + 17)} className={textCls}>{label('lmr')}</text>
            <text x={px(25)} y={px(BASKET_Y + 18.8)} className={subCls}>{sub('lmr')}</text>
          </g>
          <g opacity={fade('ab3')}>
            <text x={px(25)} y={px(DEPTH - 2.9)} className={textCls}>{label('ab3')}</text>
            <text x={px(25)} y={px(DEPTH - 1.0)} className={subCls}>{sub('ab3')}</text>
          </g>
          <g opacity={fade('c3')}>
            <text x={px(-0.6)} y={px(6)} textAnchor="end" className={textCls}>{cornerPct(cl)}</text>
            <text x={px(-0.6)} y={px(7.9)} textAnchor="end" className={subCls}>{cl[0]}/{cl[1]}</text>
            <text x={px(50.6)} y={px(6)} textAnchor="start" className={textCls}>{cornerPct(cr)}</text>
            <text x={px(50.6)} y={px(7.9)} textAnchor="start" className={subCls}>{cr[0]}/{cr[1]}</text>
          </g>
        </g>
      </svg>
      <figcaption className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">
        <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-gray-700 dark:bg-gray-200 align-[0px]" />made</span>
        <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full border border-gray-500 align-[0px]" />missed</span>
        <span><i className="mr-1.5 inline-block h-2.5 w-3 rounded-sm bg-red-200 dark:bg-red-900/60 align-[-1px]" />hot (above league in the area)</span>
        <span><i className="mr-1.5 inline-block h-2.5 w-3 rounded-sm bg-blue-200 dark:bg-blue-900/60 align-[-1px]" />cold</span>
        <span>Labels: his FG% {period.when}, makes/attempts below (rim {sub('rim')}).</span>
      </figcaption>
    </figure>
  )
}
