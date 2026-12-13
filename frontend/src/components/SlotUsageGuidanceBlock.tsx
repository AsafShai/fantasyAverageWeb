import type { SlotBalancePresentation, SlotUsageGuidancePlan } from '../utils/slotUsageAnalysis'
import { slotBalanceBadgeClass } from './slotBalanceStyles'

export type { SlotGuidanceChip, SlotUsageGuidancePlan } from '../utils/slotUsageAnalysis'

interface SlotUsageGuidanceBlockProps {
  balance?: SlotBalancePresentation | null
  plan: SlotUsageGuidancePlan
  footnote?: string | null
  /** Manager hint row — slightly tighter typography. */
  variant?: 'alert' | 'hint'
}

function Chip({
  slot,
  games,
  tone,
}: {
  slot: string
  games: number
  tone: 'fill' | 'avoid'
}) {
  const sign = tone === 'fill' ? '−' : '+'
  const toneClass =
    tone === 'fill'
      ? 'border-emerald-300/80 bg-emerald-50 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100'
      : 'border-amber-300/80 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100'
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold tabular-nums leading-none sm:text-xs ${toneClass}`}
    >
      <span>{slot}</span>
      <span className="font-extrabold opacity-90">
        {sign}
        {Math.round(games)}
      </span>
    </span>
  )
}

export function hasSlotUsageGuidance(plan: SlotUsageGuidancePlan): boolean {
  return plan.fillFirst.length > 0 || plan.avoidIfPossible.length > 0
}

export default function SlotUsageGuidanceBlock({
  balance,
  plan,
  footnote,
  variant = 'alert',
}: SlotUsageGuidanceBlockProps) {
  if (!balance && !hasSlotUsageGuidance(plan)) return null

  const labelClass =
    variant === 'hint'
      ? 'slot-guidance-label slot-guidance-label--hint'
      : 'slot-guidance-label text-[10px] font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300'
  const disclaimerClass =
    variant === 'hint'
      ? 'slot-guidance-note slot-guidance-note--hint'
      : 'text-[10px] font-medium leading-snug text-gray-600 dark:text-gray-400'

  const rowClass = `flex flex-wrap items-center gap-x-2 gap-y-1 ${variant === 'hint' ? 'text-[11px]' : ''}`

  return (
    <div className={`flex flex-col ${variant === 'alert' ? 'gap-1.5' : 'gap-1.5'}`} data-testid="slot-usage-guidance">
      {balance && (variant === 'alert' || balance.detail) && (
        <div
          className={`${rowClass} gap-2`}
          data-testid={variant === 'alert' ? 'slot-balance-severity' : undefined}
        >
          {variant === 'alert' && (
            <span className={slotBalanceBadgeClass(balance.level)}>{balance.title}</span>
          )}
          {balance.detail && (
            <span
              className={
                variant === 'hint'
                  ? 'slot-guidance-headline text-[11px] font-semibold'
                  : 'text-[11px] font-semibold text-gray-800 dark:text-gray-100'
              }
            >
              {balance.detail}
            </span>
          )}
        </div>
      )}

      {plan.fillFirst.length > 0 && (
        <div className={rowClass}>
          <p className={`${labelClass} shrink-0`}>Fill</p>
          <div className="flex flex-wrap gap-1">
            {plan.fillFirst.map(c => (
              <Chip key={c.slot} slot={c.slot} games={c.games} tone="fill" />
            ))}
          </div>
        </div>
      )}

      {plan.avoidIfPossible.length > 0 && (
        <div className={rowClass}>
          <p className={`${labelClass} shrink-0`}>Too many</p>
          <div className="flex flex-wrap gap-1">
            {plan.avoidIfPossible.map(c => (
              <Chip key={c.slot} slot={c.slot} games={c.games} tone="avoid" />
            ))}
          </div>
        </div>
      )}

      {hasSlotUsageGuidance(plan) && (
        <p className={disclaimerClass}>Unless must-start or heavy game nights.</p>
      )}

      {footnote && variant === 'hint' && (
        <p className="slot-guidance-footnote">{footnote}</p>
      )}
    </div>
  )
}