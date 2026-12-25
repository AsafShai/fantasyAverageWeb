import { useState } from 'react'
import { FF_MANAGER_HINTS } from '../../config/featureFlags'
import { useMyTeam } from '../../context/MyTeamContext'
import { useTeamHints, type UseTeamHintsOptions } from '../../hooks/useTeamHints'
import type { PaceContext } from '../../utils/slotProjection'
import type { TeamHint } from '../../utils/teamHints/types'
import type { RosterDay, TeamDetail } from '../../types/api'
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

interface ManagerHintsCardProps extends UseTeamHintsOptions {
  teamId: number
  teamName?: string | null
  className?: string
  layout?: HintsLayout
  /** Inside mobile Card — hide duplicate section title. */
  embedded?: boolean
}

export default function ManagerHintsCard({
  teamId,
  teamName,
  teamDetail,
  rosterDay,
  slateDate,
  slotPace,
  includeSchedule = true,
  className = '',
  layout = 'desktop',
  embedded = false,
}: ManagerHintsCardProps) {
  const { visible, hiddenCount, dismiss, teamName: loadedName, expandAll } = useTeamHints(teamId, {
    teamDetail,
    rosterDay,
    slateDate,
    slotPace,
    includeSchedule,
  })
  const [expanded, setExpanded] = useState(false)
  const displayName = teamName ?? loadedName ?? 'your team'
  const rows = expanded ? expandAll : visible

  if (expandAll.length === 0) return null

  const sectionClass = [
    'mgr-hints-section',
    layout === 'desktop' ? 'mgr-hints-section--desktop' : 'mgr-hints-section--mobile',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  const head = (
    <div className={`mgr-hints-head ${layout === 'desktop' && !embedded ? 'mgr-hints-head--desktop' : ''}`}>
      {embedded ? (
        <div className="flex items-center gap-2">
          <p className="mgr-hints-sub">
            for {displayName} · roster, ranks & tonight&apos;s slate
          </p>
          <WeightedMark />
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <h2 className="mgr-hints-title">Manager hints</h2>
            <WeightedMark />
          </div>
          <p className="mgr-hints-sub">
            for {displayName} · roster, ranks & tonight&apos;s slate
          </p>
        </>
      )}
    </div>
  )

  return (
    <section className={sectionClass} aria-label="Manager hints">
      {head}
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
    </section>
  )
}

/** Team page: only for the user’s own team. */
export function ManagerHintsTeamSection({
  teamId,
  layout = 'desktop',
  teamDetail,
  rosterDay,
  slateDate,
  slotPace,
}: {
  teamId: number
  layout?: HintsLayout
  teamDetail?: TeamDetail | null
  rosterDay?: RosterDay | null
  slateDate?: string | null
  slotPace?: PaceContext
}) {
  const { myTeamId, myTeam, isMyTeam } = useMyTeam()
  if (!FF_MANAGER_HINTS || !isMyTeam(teamId)) return null
  return (
    <ManagerHintsCard
      teamId={myTeamId!}
      teamName={myTeam?.team_name}
      teamDetail={teamDetail}
      rosterDay={rosterDay}
      slateDate={slateDate}
      slotPace={slotPace}
      layout={layout}
      embedded={layout === 'mobile'}
    />
  )
}
