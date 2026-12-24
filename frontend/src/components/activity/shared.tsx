import type { ReactNode } from 'react'
import type { MoveKind, PlayerStint } from '../../types/activity'
import type { StatMode } from '../../utils/leagueActivity'
import { rankTone, signedZ, valueTitle } from './stintValue'
import { Toggle } from '../../ui'
import { SIDE_DOT } from './side.tones'

// The two sides of a trade. Validated as a categorical pair (light and dark)
// so they stay distinct for color-blind viewers; every use also carries a label.
export const SIDE_BAR = SIDE_DOT
export const SIDE_PANEL = [
  'bg-tint-blue',
  'bg-tint-orange',
] as const

export function SideDot({ side }: { side: 0 | 1 }) {
  return <span aria-hidden="true" className={`mr-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full align-[-1px] ${SIDE_DOT[side]}`} />
}

const KIND_LABEL: Record<MoveKind, string> = {
  add: 'Added',
  drop: 'Dropped',
  waiver: 'Waiver claim',
  trade_drop: 'Dropped for trade',
  trade: 'Trade',
}

const KIND_TONE: Record<MoveKind, string> = {
  add: 'bg-chip-emerald text-on-chip-emerald',
  waiver: 'bg-chip-emerald text-on-chip-emerald',
  drop: 'bg-sunken-2 text-ink-4',
  trade_drop: 'bg-sunken-2 text-ink-4',
  trade: 'bg-chip-blue text-on-chip-blue',
}

export function KindPill({ kind }: { kind: MoveKind }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-2xs font-semibold whitespace-nowrap ${KIND_TONE[kind]}`}>
      {KIND_LABEL[kind]}
    </span>
  )
}

export function Pill({ children, tone = 'neutral', title }: { children: ReactNode; tone?: 'neutral' | 'warn' | 'ok'; title?: string }) {
  const tones = {
    neutral: 'bg-sunken-2 text-ink-4',
    warn: 'bg-chip-amber text-on-chip-amber',
    ok: 'bg-chip-emerald text-on-chip-emerald',
  }
  return (
    <span title={title} className={`inline-flex items-center rounded-full px-2 py-0.5 text-2xs font-semibold whitespace-nowrap ${tones[tone]}`}>
      {children}
    </span>
  )
}

export function StatModeToggle({ mode, onChange }: { mode: StatMode; onChange: (m: StatMode) => void }) {
  return (
    <div role="group" aria-label="Stat mode" className="flex overflow-hidden rounded-lg border border-line-strong text-sm">
      {(['totals', 'per_game'] as const).map(m => (
        <Toggle on={mode === m} key={m} onClick={() => onChange(m)} className="px-3 py-1.5">
          {m === 'totals' ? 'Totals' : 'Per Game'}
        </Toggle>
      ))}
    </div>
  )
}

export const SELECT_CLASS =
  'rounded-md border border-line-strong bg-field px-2 py-1.5 text-sm text-ink'

const CHIP = 'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs whitespace-nowrap tabular-nums'

/** Rank and z-score of a stint against the league over the same dates, as two labeled pills. */
export function ValueChips({ stint }: { stint: PlayerStint }) {
  const v = stint.value
  if (!v) return null
  const title = valueTitle(stint)
  return (
    <>
      <span title={title} className={`${CHIP} ${rankTone(v.rank)}`}>
        <span className="font-normal opacity-80">Rank</span>
        <span className="font-semibold">{v.rank}</span>
      </span>
      <span title={title} className={`${CHIP} bg-sunken-2 text-ink-3`}>
        <span className="font-normal opacity-80">Z-score</span>
        <span className="font-semibold">{signedZ(v.z)}</span>
      </span>
    </>
  )
}
