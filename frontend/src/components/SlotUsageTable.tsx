import { useMemo } from 'react'
import type { SlotUsage } from '../types/api'
import {
  SLOT_NAMES, SLOT_CAPS, SLOT_MULTIPLICITY, formatCap, formatSlotNumber, projectSlot, slotStatus, type PaceContext,
} from '../utils/slotProjection'
import { analyzeSlotUsage, paceBarLevel, projectedShortBarLevel } from '../utils/slotUsageAnalysis'
import SlotUsageGuidanceBlock from './SlotUsageGuidanceBlock'
import { SLOT_BALANCE_PANEL_CLASS } from './slotBalanceStyles'
import { cx, Table } from '../ui'
import { B2B_FILL } from '../ui/tones'

const NO_PACE: PaceContext = { avgPace: null, gameDaysLeft: null }

interface SlotUsageTableProps {
  slotUsage: Record<string, SlotUsage>
  pace?: PaceContext
  /** Per slot, tonight's marker beside the Used number ("+1 live" / "+1 tonight"). */
  tonightNote?: (slot: string) => string | null
}

const FILL = { on: 'bg-accent', warn: B2B_FILL, red: 'bg-bad-solid' } as const

function PaceFigures({ avgPace, gameDaysLeft }: PaceContext) {
  const pace = typeof avgPace === 'number' && avgPace > 0 ? avgPace : null
  if (pace === null && typeof gameDaysLeft !== 'number') return null
  return (
    <dl className="mb-2.5 flex gap-1.5">
      {pace !== null && (
        <div className="flex flex-1 items-center gap-2.5 rounded-lg bg-sunken px-2.5 py-1.5">
          <span className="h-9 w-[3px] shrink-0 rounded-full bg-ink" aria-hidden="true" />
          <div>
            <dt className="text-xs font-semibold text-ink-3">NBA pace</dt>
            <dd className="whitespace-nowrap text-2xs text-muted"><b className="text-[22px] font-bold leading-6 tabular-nums text-ink">{pace.toFixed(1)}</b> games per slot</dd>
          </div>
        </div>
      )}
      {typeof gameDaysLeft === 'number' && (
        <div className="rounded-lg bg-sunken px-2.5 py-1.5">
          <dt className="whitespace-nowrap text-xs font-semibold text-ink-3">Game days left</dt>
          <dd className="text-[22px] font-bold leading-6 tabular-nums text-ink">{gameDaysLeft}</dd>
        </div>
      )}
    </dl>
  )
}

/** Games used per lineup slot against the NBA's pace, where the season is heading, and the most still possible. */
export default function SlotUsageTable({ slotUsage, pace = NO_PACE, tonightNote }: SlotUsageTableProps) {
  const analysis = useMemo(() => analyzeSlotUsage(slotUsage, pace), [slotUsage, pace])
  const bySlot = new Map(analysis.rows.map(row => [row.slot, row]))
  const avgPace = typeof pace.avgPace === 'number' && pace.avgPace > 0 ? pace.avgPace : null

  return (
    <div>
      <PaceFigures {...pace} />
      {analysis.balance && (
        <div role="status" data-testid="slot-usage-alert" className={`mb-2 rounded-lg border px-2.5 py-2 ${SLOT_BALANCE_PANEL_CLASS[analysis.balance.level]}`}>
          <SlotUsageGuidanceBlock balance={analysis.balance} plan={analysis.guidance} variant="alert" />
        </div>
      )}
      <Table aria-label="Lineup slot use" size="own" head="own" box={false} className="w-full">
        <thead>
          <tr className="text-2xs text-muted [&>th]:pb-1 [&>th]:font-semibold">
            <th scope="col" className="w-[3.1rem] text-left">Slot</th>
            <th scope="col" className="text-left">vs pace</th>
            <th scope="col" className="w-[4.6rem] text-right">Used</th>
            <th scope="col" className="w-[4.2rem] text-right">Projected</th>
            <th scope="col" className="w-9 text-right">Max</th>
          </tr>
        </thead>
        <tbody>
          {SLOT_NAMES.map(slot => {
            const usage = slotUsage[slot]
            const analyzed = bySlot.get(slot)
            const projection = analyzed?.projection ?? (usage ? projectSlot(usage.games_used, slot, pace) : null)
            const status = analyzed?.status ?? (projection ? slotStatus(projection, slot, pace) : null)
            const cap = SLOT_CAPS[slot]
            const short = status?.short ?? null
            const lost = status?.lost ?? null
            const behind = analyzed?.behindGames ?? status?.behindPace ?? null
            const ahead = analyzed?.aheadGames ?? null
            const bar = paceBarLevel(behind, ahead)
            const plus = tonightNote?.(slot)
            const used = projection?.usedTotal ?? null
            const share = (games: number) => `${Math.max(0, Math.min(100, (games / cap) * 100))}%`
            return (
              <tr key={slot} className="border-t border-line-soft align-middle text-xs tabular-nums [&>*]:py-1">
                <th scope="row" className="text-left font-bold leading-tight text-ink">
                  {slot}
                  <span className="block whitespace-nowrap text-3xs font-medium text-muted">/{formatCap(slot)}</span>
                </th>
                <td className="pr-3">
                  <span className="relative block h-2 rounded-full bg-track" aria-hidden="true">
                    <span className={cx('absolute inset-y-0 left-0 rounded-full', FILL[bar])} style={{ width: share(used ?? 0) }} />
                    {avgPace !== null && <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 rounded-full bg-ink ring-[1.5px] ring-surface" style={{ left: share(avgPace * SLOT_MULTIPLICITY[slot]) }} />}
                  </span>
                </td>
                <td className="text-right leading-tight">
                  {plus && <span className="mr-1 text-2xs font-semibold text-good" title={plus} data-testid="slot-tonight">{plus.split(' ')[0]}<span className="sr-only"> {plus.split(' ')[1]}</span></span>}
                  <b className="text-compact font-bold text-ink">{formatSlotNumber(used)}</b>
                  <span className={cx('block text-2xs', bar === 'on' ? 'text-muted' : 'font-bold text-caution-strong')}>
                    {behind != null ? `${formatSlotNumber(behind)} behind` : ahead != null ? `${formatSlotNumber(ahead)} ahead` : avgPace !== null && used !== null ? 'on pace' : ''}
                  </span>
                </td>
                <td className="text-right leading-tight">
                  <b className="text-compact font-bold text-ink">{formatSlotNumber(projection?.estimatedRounded ?? null)}</b>
                  <span className={cx('block text-2xs', projectedShortBarLevel(short, slot) === 'on' ? 'text-muted' : 'font-bold text-caution-strong')}>
                    {short !== null ? `${formatSlotNumber(short)} short` : projection?.estimatedRounded != null ? 'full' : ''}
                  </span>
                </td>
                <td className="text-right leading-tight">
                  <b className={cx('text-compact font-bold', lost === null ? 'text-ink' : 'text-bad')}>{formatSlotNumber(projection?.maxGamesTotal ?? null)}</b>
                  {lost !== null && <span className="block whitespace-nowrap text-2xs font-bold text-bad">{formatSlotNumber(lost)} lost</span>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </Table>
    </div>
  )
}
