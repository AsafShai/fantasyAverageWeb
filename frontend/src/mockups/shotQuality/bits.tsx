// Small presentational pieces shared by the mockups. The pills and badges copy
// the classes of the private DeltaPill / StatusBadge / Caret in pages/Trends.tsx;
// a real build would move those into a shared file and import them here.
import type { ReactNode } from 'react'
import { signed } from './format'

export function DeltaPill({ value, unit = '', decimals = 1 }: { value: number; unit?: string; decimals?: number }) {
  const up = value >= 0
  return (
    <span
      className={`inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-full text-xs whitespace-nowrap ${
        up
          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400'
          : 'bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400'
      }`}
    >
      {up ? '▲' : '▼'} {signed(value, decimals)}{unit}
    </span>
  )
}

export function OwnerBadge({ owner, myTeam }: { owner: string; myTeam?: boolean }) {
  if (owner === 'FA') {
    return <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300">FA</span>
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-gray-400 dark:text-gray-500 text-xs">
      {owner}
      {myTeam && (
        <span className="inline-flex shrink-0 items-center rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
          My Team
        </span>
      )}
    </span>
  )
}

export function Caret() {
  return (
    <svg viewBox="0 0 8 10" aria-hidden="true" className="inline-block w-2 h-2.5 mr-1.5 align-[-1px] text-gray-400 dark:text-gray-500">
      <path d="M0 0 L8 5 L0 10 Z" fill="currentColor" />
    </svg>
  )
}

/** Labels one mockup on the page: what it is and where it would live. */
export function MockSection({ step, title, where, children }: { step: string; title: string; where: string; children: ReactNode }) {
  return (
    <section className="mb-12">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-gray-200 dark:border-gray-700 pb-2">
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">{step}</span>
        <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">{title}</h2>
        <span className="text-sm text-gray-500 dark:text-gray-400">{where}</span>
      </div>
      {children}
    </section>
  )
}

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
export function RangeLegend({ tip }: { tip?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">
      <span className="inline-flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded-full bg-gray-900 dark:bg-gray-100" />this season</span>
      <span className="inline-flex items-center gap-1.5"><i className="inline-block h-3 w-0.5 rounded bg-gray-500 dark:bg-gray-400" />baseline</span>
      <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-6 rounded-full bg-gray-200 dark:bg-gray-700" />normal range</span>
      {tip}
    </div>
  )
}
