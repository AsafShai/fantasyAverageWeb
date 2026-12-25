import { RangeStrip } from '../shooting/RangeStrip'
import { shotsWord, signed, verdict } from '../shooting/format'
import type { RegressionStatItem } from '../../types/api'
import { MAKES_LABEL, normalizeDelta } from '../../utils/trendsShared'

/** Small cells of the Trends tables. */

export function Caret({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 8 10"
      aria-hidden="true"
      className={`inline-block w-2 h-2.5 mr-1.5 align-[-1px] transition-transform ${open ? 'rotate-90 text-focus' : 'text-faint'}`}
    >
      <path d="M0 0 L8 5 L0 10 Z" fill="currentColor" />
    </svg>
  )
}

export function StatusBadge({ fantasyStatus }: { fantasyStatus: string }) {
  if (fantasyStatus === 'FA') {
    return <span className="inline-block text-3xs font-bold px-2 py-0.5 rounded-full bg-chip-blue text-link-strong">FA</span>
  }
  return <span className="text-faint text-xs">{fantasyStatus}</span>
}

// good: colour override for reverse-scored categories (TO), where a rise is bad.
// The arrow always follows the raw direction; the colour follows fantasy value.
export function DeltaPill({ value, unit, decimals = 1, good }: { value: number; unit: string; decimals?: number; good?: boolean }) {
  const up = value >= 0
  const sign = up ? '+' : ''
  return (
    <span
      className={`inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-full text-xs whitespace-nowrap ${
        good ?? up
          ? 'bg-chip-emerald text-good-strong'
          : 'bg-chip-red text-danger'
      }`}
    >
      {up ? '▲' : '▼'} {sign}{value.toFixed(decimals)}{unit}
    </span>
  )
}

export function RoleBadge({ badge }: { badge: string | null }) {
  if (!badge) return <span className="text-faint">—</span>
  const up = badge.includes('↑')
  return (
    <span className={`inline-block text-2xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${up ? 'bg-chip-emerald text-good-strong' : 'bg-chip-red text-danger'}`}>
      {badge}
    </span>
  )
}

export function NormalizePill({ stat }: { stat: RegressionStatItem }) {
  const delta = normalizeDelta(stat)
  return (
    <span className={`whitespace-nowrap ${delta >= 0 ? 'text-good' : 'text-danger'}`}>
      {delta >= 0 ? '+' : ''}{delta.toFixed(2)} {MAKES_LABEL[stat.stat]}/g
    </span>
  )
}

export function ZCell({ z }: { z: number | null }) {
  if (z === null) return <span className="text-faint">—</span>
  return (
    <span className="whitespace-nowrap text-ink-3 tabular-nums">
      {z >= 0 ? '+' : ''}{z.toFixed(2)}
    </span>
  )
}

/** "How unusual": the luck test as a small picture (grey band = normal range) and its σ. */
export function UnusualCell({ sigma, k }: { sigma: number | null | undefined; k: number }) {
  if (sigma == null) return <span className="text-faint">—</span>
  const out = Math.abs(sigma) >= k
  return (
    <span className="inline-flex items-center gap-1.5" title={verdict(sigma, k)}>
      <RangeStrip className="h-4 w-16" min={-3} max={3} bandLo={-k} bandHi={k} baseline={0} value={sigma} outside={out} />
      <span className={`text-2xs tabular-nums ${out ? 'font-semibold text-ink' : 'text-muted'}`}>{signed(sigma, 1)}σ</span>
    </span>
  )
}

/** "Makes vs league": eFG% minus expected eFG% (ESPN shots), FG% rows only, and whether his shots got easier. */
export function ShotMakingCell({ s }: { s: RegressionStatItem }) {
  if (s.shot_making == null) return <span className="text-faint">—</span>
  return (
    <span className="whitespace-nowrap" title={s.shot_making_sigma != null ? `${signed(s.shot_making_sigma, 1)}σ` : undefined}>
      <span className={`font-semibold tabular-nums ${s.shot_making >= 0 ? 'text-good' : 'text-danger'}`}>{signed(s.shot_making, 1)}</span>
      {s.xefg_change != null && <span className="block text-3xs text-faint">{shotsWord(s.xefg_change)}</span>}
    </span>
  )
}

export function BaselineCell({ s }: { s: RegressionStatItem }) {
  if (!s.baseline_adjusted) return <>{s.baseline_pct.toFixed(1)}%</>
  return (
    <span className="underline decoration-dotted underline-offset-2 cursor-help"
      title={`Adjusted for his mix of 2s and 3s: his earlier 2P% and 3P% on this season's share of each${s.baseline_plain_pct != null ? ` (plain FG%: ${s.baseline_plain_pct.toFixed(1)}%)` : ''}.`}>
      {s.baseline_pct.toFixed(1)}%
    </span>
  )
}

/** Few games in the window: the change is shaky. */
export function PartialMark() {
  return <span className="ml-1.5 text-3xs font-semibold px-1.5 py-0.5 rounded bg-sunken-2 text-muted">partial</span>
}
