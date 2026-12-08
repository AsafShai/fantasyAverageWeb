// Mockup: half-court shot chart for the Shooting Breakdown card. Zones are tinted by the
// player's FG% against the league's in the same zone; dots are his shots this season
// (filled = made). Coordinates are ESPN's play-by-play feet (basket at x 25, y 1).
import { NAW_CHART, NAW_ZONES } from './sampleData'

type ZoneKey = (typeof NAW_ZONES)[number]['key']

const BASKET_Y = 5.25 // real court: hoop centre 5.25 ft from the baseline
const ARC_R = 23.75
const CORNER_X = 3
const BREAK_Y = BASKET_Y + Math.sqrt(ARC_R ** 2 - (25 - CORNER_X) ** 2) // ≈ 14.2 ft
const DEPTH = 32 // ft of court shown
const S = 10 // svg units per ft

const px = (ft: number) => ft * S
/** ESPN y is measured from the hoop (≈ 1); move it to baseline feet and clamp shots behind the board. */
const courtY = (espnY: number) => Math.max(0.4, espnY - 1 + BASKET_Y)

/** Inside the three-point line: up the corner lines, then the arc. */
const insideArc = [
  `M${px(CORNER_X)} 0`, `L${px(CORNER_X)} ${px(BREAK_Y)}`,
  `A${px(ARC_R)} ${px(ARC_R)} 0 0 0 ${px(50 - CORNER_X)} ${px(BREAK_Y)}`,
  `L${px(50 - CORNER_X)} 0`, 'Z',
].join(' ')

/** Shot-chart convention: red = hot (above league FG% in the zone), blue = cold, grey near even. */
function tint(diff: number): string {
  if (diff <= -6) return 'fill-blue-200 dark:fill-blue-900/60'
  if (diff <= -2) return 'fill-blue-100 dark:fill-blue-950/60'
  if (diff < 2) return 'fill-gray-100 dark:fill-gray-800'
  if (diff < 6) return 'fill-red-100 dark:fill-red-950/60'
  return 'fill-red-200 dark:fill-red-900/60'
}

export default function ShotChart() {
  const z = Object.fromEntries(NAW_ZONES.map(r => [r.key, r])) as Record<ZoneKey, (typeof NAW_ZONES)[number]>
  const diff = (k: ZoneKey) => z[k].fg[1] - z[k].league
  const label = (k: ZoneKey) => `${z[k].fg[1].toFixed(0)}%`
  const sub = (k: ZoneKey) => `${z[k].made[1]}/${z[k].att[1]}`
  const lineCls = 'fill-none stroke-gray-400/80 dark:stroke-gray-500'
  const textCls = 'fill-gray-900 dark:fill-gray-50 text-[19px] font-bold'
  const subCls = 'fill-gray-600 dark:fill-gray-300 text-[13px] font-medium'
  const [cl, cr] = NAW_CHART.corners

  return (
    <figure className="m-0">
      <svg viewBox={`-70 -4 640 ${px(DEPTH) + 8}`} className="w-full h-auto" role="img"
        aria-label={`Shot chart, ${NAW_CHART.shots.length} shots this season, zones shaded by FG% against the league`}>
        <defs>
          <clipPath id="sq-court"><rect x="0" y="0" width={px(50)} height={px(DEPTH)} /></clipPath>
        </defs>
        <g clipPath="url(#sq-court)">
          <rect x="0" y="0" width={px(50)} height={px(DEPTH)} className={tint(diff('ab3'))} />
          <rect x="0" y="0" width={px(CORNER_X)} height={px(BREAK_Y)} className={tint(diff('c3'))} />
          <rect x={px(50 - CORNER_X)} y="0" width={px(CORNER_X)} height={px(BREAK_Y)} className={tint(diff('c3'))} />
          <path d={insideArc} className={tint(diff('lmr'))} />
          <circle cx={px(25)} cy={px(BASKET_Y)} r={px(14)} className={tint(diff('smr'))} />
          <circle cx={px(25)} cy={px(BASKET_Y)} r={px(4)} className={tint(diff('rim'))} />
          {/* lines: three-point line, zone rings, paint, hoop */}
          <path d={insideArc} className={lineCls} strokeWidth="2" />
          <circle cx={px(25)} cy={px(BASKET_Y)} r={px(14)} className={lineCls} strokeDasharray="4 4" />
          <circle cx={px(25)} cy={px(BASKET_Y)} r={px(4)} className={lineCls} strokeDasharray="4 4" />
          <rect x={px(17)} y="0" width={px(16)} height={px(19)} className={lineCls} strokeWidth="1" opacity="0.5" />
          <line x1={px(22)} y1={px(4)} x2={px(28)} y2={px(4)} className="stroke-gray-500" strokeWidth="2" />
          <circle cx={px(25)} cy={px(BASKET_Y)} r={px(0.75)} className="fill-none stroke-orange-500" strokeWidth="2" />
          {NAW_CHART.shots.map(([x, y, made], i) => made
            ? <circle key={i} cx={px(x)} cy={px(courtY(y))} r="4" className="fill-gray-800/70 dark:fill-gray-100/80" />
            : <circle key={i} cx={px(x)} cy={px(courtY(y))} r="3.5" className="fill-none stroke-gray-500/70 dark:stroke-gray-400/70" strokeWidth="1.2" />)}
        </g>
        <rect x="0" y="0" width={px(50)} height={px(DEPTH)} className="fill-none stroke-gray-300 dark:stroke-gray-600" />

        {/* zone labels: his FG% this season, then makes/attempts */}
        <g textAnchor="middle" style={{ paintOrder: 'stroke' }} className="stroke-white/90 dark:stroke-gray-900/90" strokeWidth="4">
          <text x={px(25)} y={px(BASKET_Y + 3.1)} className={textCls}>{label('rim')}</text>
          <text x={px(25)} y={px(BASKET_Y + 9.5)} className={textCls}>{label('smr')}</text>
          <text x={px(25)} y={px(BASKET_Y + 11.3)} className={subCls}>{sub('smr')}</text>
          <text x={px(25)} y={px(BASKET_Y + 17)} className={textCls}>{label('lmr')}</text>
          <text x={px(25)} y={px(BASKET_Y + 18.8)} className={subCls}>{sub('lmr')}</text>
          <text x={px(25)} y={px(DEPTH - 2.9)} className={textCls}>{label('ab3')}</text>
          <text x={px(25)} y={px(DEPTH - 1.0)} className={subCls}>{sub('ab3')}</text>
          <text x={px(-0.6)} y={px(6)} textAnchor="end" className={textCls}>{Math.round((cl[0] / cl[1]) * 100)}%</text>
          <text x={px(-0.6)} y={px(7.9)} textAnchor="end" className={subCls}>{cl[0]}/{cl[1]}</text>
          <text x={px(50.6)} y={px(6)} textAnchor="start" className={textCls}>{Math.round((cr[0] / cr[1]) * 100)}%</text>
          <text x={px(50.6)} y={px(7.9)} textAnchor="start" className={subCls}>{cr[0]}/{cr[1]}</text>
        </g>
      </svg>
      <figcaption className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">
        <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-gray-700 dark:bg-gray-200 align-[0px]" />made</span>
        <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full border border-gray-500 align-[0px]" />missed</span>
        <span><i className="mr-1.5 inline-block h-2.5 w-3 rounded-sm bg-red-200 dark:bg-red-900/60 align-[-1px]" />hot (above league in the zone)</span>
        <span><i className="mr-1.5 inline-block h-2.5 w-3 rounded-sm bg-blue-200 dark:bg-blue-900/60 align-[-1px]" />cold</span>
        <span>Labels: his FG% this season, makes/attempts below (rim {sub('rim')}).</span>
      </figcaption>
    </figure>
  )
}
