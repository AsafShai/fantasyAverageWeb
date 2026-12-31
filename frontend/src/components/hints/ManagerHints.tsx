import { useState } from 'react'
import type { useTeamHints } from '../../hooks/useTeamHints'
import type { TeamHint } from '../../utils/teamHints/types'
import { HintPlayerRow } from './HintPlayerRow'
import SlotUsageGuidanceBlock from '../SlotUsageGuidanceBlock'
import { hasSlotUsageGuidance } from '../../utils/slotUsageAnalysis'
import type { SlotBalancePresentation, SlotUsageGuidancePlan } from '../../utils/slotUsageAnalysis'
import { SLOT_BALANCE_PANEL_CLASS, slotBalanceBadgeClass } from '../slotBalanceStyles'
import './hints.css'
import { Button } from '../../ui'
import { WeightedMark } from '../WeightedMark'

function slotHintPayload(hint: TeamHint): {
  plan: SlotUsageGuidancePlan
  balance: SlotBalancePresentation | null
} | null {
  if (hint.id !== 'schedule-slot-usage-gaps') return null
  const plan = hint.evidence?.guidance as SlotUsageGuidancePlan | undefined
  const balance = (hint.evidence?.balance as SlotBalancePresentation | undefined) ?? null
  if (!plan || (!balance && !hasSlotUsageGuidance(plan))) return null
  return { plan, balance }
}

const SEVERITY_BORDER: Record<TeamHint['severity'], string> = {
  opportunity: 'border-l-good-solid',
  warning: 'border-l-warning-solid',
  info: 'border-l-mark',
}

type HintsLayout = 'desktop' | 'mobile'

function HintRow({
  hint,
  onDismiss,
  layout,
}: {
  hint: TeamHint
  onDismiss?: (h: TeamHint) => void
  layout: HintsLayout
}) {
  const slotPayload = slotHintPayload(hint)
  const slotBalance = slotPayload?.balance ?? null

  return (
    <li
      className={
        slotBalance
          ? `mgr-hint-row mgr-hint-row--slot-balance rounded-lg border px-2.5 py-2 sm:px-3 ${SLOT_BALANCE_PANEL_CLASS[slotBalance.level]} ${layout === 'mobile' ? 'mgr-hint-row--mobile' : ''}`
          : `mgr-hint-row border-l-[3px] ${SEVERITY_BORDER[hint.severity]} ${layout === 'mobile' ? 'mgr-hint-row--mobile' : ''}`
      }
    >
      <div className="mgr-hint-row-head">
        <div className="min-w-0 flex-1">
          {slotBalance ? (
            <span className={`${slotBalanceBadgeClass(slotBalance.level)} mb-1`}>{hint.title}</span>
          ) : (
            <p className="mgr-hint-title">{hint.title}</p>
          )}
          {slotPayload ? (
            <div className="mgr-hint-body mgr-hint-body--slot-balance">
              <SlotUsageGuidanceBlock
                balance={slotPayload.balance}
                plan={slotPayload.plan}
                footnote={(hint.evidence?.footnote as string | null) ?? null}
                variant="hint"
              />
            </div>
          ) : (
            <p className="mgr-hint-body whitespace-pre-line">{hint.body}</p>
          )}
          {hint.players && hint.players.length > 0 && (
            <ul
              className={`mgr-hint-players${layout === 'mobile' ? ' mgr-hint-players--mobile' : ''}`}
            >
              {hint.players.map((pl) => (
                <HintPlayerRow key={pl.playerId ?? pl.name} player={pl} layout={layout} />
              ))}
            </ul>
          )}
        </div>
        {onDismiss && (
          <button
            type="button"
            className="mgr-hint-dismiss shrink-0"
            onClick={() => onDismiss(hint)}
            aria-label="Dismiss hint"
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>
    </li>
  )
}

/** The hints of a team, most useful first. The window around it brings the title. */
export function ManagerHints({ hints, teamName, layout = 'desktop' }: {
  hints: ReturnType<typeof useTeamHints>
  teamName?: string | null
  layout?: HintsLayout
}) {
  const { visible, hiddenCount, dismiss, expandAll } = hints
  const [expanded, setExpanded] = useState(false)
  const rows = expanded ? expandAll : visible

  return (
    <div className={`mgr-hints-section mgr-hints-section--${layout}`}>
      <div className="mgr-hints-head">
        <div className="flex items-center gap-2">
          <p className="mgr-hints-sub">for {teamName ?? 'your team'} · roster, ranks & tonight&apos;s slate</p>
          <WeightedMark stripe={false} />
        </div>
      </div>
      {rows.length === 0 && <p className="mgr-hints-sub">No hints right now.</p>}
      <ul className="mgr-hints-list">
        {rows.map((h) => (
          <HintRow key={h.id} hint={h} onDismiss={dismiss} layout={layout} />
        ))}
      </ul>
      {!expanded && hiddenCount > 0 && (
        <Button variant="link" className="mt-3 text-xs font-semibold" onClick={() => setExpanded(true)}>
          Show {hiddenCount} more
        </Button>
      )}
    </div>
  )
}
