import type { SlotAlertLevel } from '../utils/slotUsageAnalysis'

type BalanceLevel = Exclude<SlotAlertLevel, 'none'>

/** Panel chrome for slot rebalance alerts (team table + manager hints). */
export const SLOT_BALANCE_PANEL_CLASS: Record<BalanceLevel, string> = {
  watch: 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100',
  action:
    'border-orange-200 bg-orange-50 text-orange-950 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-100',
  urgent: 'border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-100',
}

export const SLOT_BALANCE_BADGE_CLASS: Record<BalanceLevel, string> = {
  watch: 'bg-amber-200 text-amber-950 ring-amber-400/50 dark:bg-amber-900 dark:text-amber-50 dark:ring-amber-600/50',
  action:
    'bg-orange-300 text-orange-950 ring-orange-500/50 dark:bg-orange-900 dark:text-orange-50 dark:ring-orange-600/50',
  urgent: 'bg-rose-400 text-rose-950 ring-rose-600/50 dark:bg-rose-900 dark:text-rose-50 dark:ring-rose-700/50',
}

export function slotBalanceBadgeClass(level: BalanceLevel): string {
  return `inline-flex w-fit shrink-0 items-center rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ring-1 ring-inset sm:text-[11px] ${SLOT_BALANCE_BADGE_CLASS[level]}`
}