// Small presentational pieces shared by the mockups. The pills and badges copy
// the classes of the private DeltaPill / StatusBadge / Caret in pages/Trends.tsx;
// a real build would move those into a shared file and import them here.
import type { ReactNode } from 'react'
import type { Call } from './sampleData'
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

const CALL_STYLE: Record<Call, { label: string; cls: string; title: string }> = {
  buy: {
    label: 'Buy low',
    cls: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-800',
    title: 'Below his level by more than luck explains, on shots no harder than before. The projection rises.',
  },
  sell: {
    label: 'Sell high',
    cls: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800',
    title: 'Above his level by more than luck explains, on shots no easier than before. The projection falls.',
  },
  noise: {
    label: 'Noise',
    cls: 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700',
    title: 'Inside ±1.5σ of his level: the gap is what luck alone produces on this many attempts.',
  },
  diet: {
    label: 'Shot diet',
    cls: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800',
    title: 'The gap comes from what he shoots (more threes, fewer rim attempts), not how well. Expect it to last.',
  },
}

export function CallBadge({ call }: { call: Call }) {
  const s = CALL_STYLE[call]
  return (
    <span title={s.title} className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${s.cls}`}>
      {s.label}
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
