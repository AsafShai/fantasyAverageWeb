// The luck test as a picture, used by the Shooting tab (player page) and the
// Shooting · Season board on Trends.
import type { ReactNode } from 'react'

/** One small track: the normal range (band), the Baseline (tick) and this season (dot).
 *  The dot is dark when it sits outside the band. Values are on any scale (%, σ). */
export function RangeStrip({ min, max, bandLo, bandHi, baseline, value, outside, className = 'h-5' }: {
  min: number; max: number; bandLo: number; bandHi: number; baseline: number; value: number; outside: boolean; className?: string
}) {
  const x = (v: number) => `${((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100}%`
  return (
    <div className={`relative ${className}`} aria-hidden="true">
      <div className="absolute inset-x-0 top-1/2 h-1 -mt-0.5 rounded-full bg-gray-100 dark:bg-gray-800" />
      <div className="absolute top-1/2 h-2 -mt-1 rounded-full bg-gray-200 dark:bg-gray-700" style={{ left: x(bandLo), width: `calc(${x(bandHi)} - ${x(bandLo)})` }} />
      <div className="absolute inset-y-0 w-0.5 -ml-px rounded bg-gray-500 dark:bg-gray-400" style={{ left: x(baseline) }} />
      <div className={`absolute top-1/2 h-3.5 w-3.5 -mt-[7px] -ml-[7px] rounded-full border-2 border-white dark:border-gray-900 ${outside ? 'bg-gray-900 dark:bg-gray-100' : 'bg-gray-400 dark:bg-gray-500'}`}
        style={{ left: x(value) }} />
    </div>
  )
}

/** The legend for RangeStrip, drawn with the same marks. */
export function RangeLegend({ tip, now = 'this season' }: { tip?: ReactNode; now?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">
      <span className="inline-flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded-full bg-gray-900 dark:bg-gray-100" />{now}</span>
      <span className="inline-flex items-center gap-1.5"><i className="inline-block h-3 w-0.5 rounded bg-gray-500 dark:bg-gray-400" />baseline</span>
      <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-6 rounded-full bg-gray-200 dark:bg-gray-700" />normal range</span>
      {tip}
    </div>
  )
}
