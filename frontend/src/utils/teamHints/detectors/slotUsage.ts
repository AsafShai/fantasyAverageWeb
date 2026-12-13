import { analyzeSlotUsage, slotUsageHintBody, slotUsageHintTitle } from '../../slotUsageAnalysis'
import type { TeamHint, TeamHintsInput } from '../types'
import { formatSlotNumber } from '../../slotProjection'

export function detectSlotUsageHints(input: TeamHintsInput): TeamHint[] {
  const usage = input.teamDetail.slot_usage
  const ctx = input.slotPace
  if (!usage || Object.keys(usage).length === 0 || !ctx) return []

  const analysis = analyzeSlotUsage(usage, ctx)
  if (!analysis.balance) return []

  const priority =
    analysis.balance.level === 'urgent' ? 92 : analysis.balance.level === 'action' ? 86 : 72

  const notes = analysis.rows
    .filter(r => r.severity > 0)
    .slice(0, 4)
    .map(r => {
      const bits: string[] = []
      if (r.status.lost) bits.push(`${formatSlotNumber(r.status.lost)} lost`)
      if (r.status.short) bits.push(`${formatSlotNumber(r.status.short)} short`)
      if (r.behindGames) bits.push(`${formatSlotNumber(r.behindGames)} behind pace`)
      if (r.aheadGames) bits.push(`${formatSlotNumber(r.aheadGames)} ahead of pace`)
      return `${r.slot}: ${bits.join(', ')}`
    })

  return [
    {
      id: 'schedule-slot-usage-gaps',
      category: 'schedule',
      severity: analysis.balance.level === 'urgent' ? 'warning' : analysis.balance.level === 'action' ? 'warning' : 'info',
      priority,
      title: slotUsageHintTitle(analysis),
      body: slotUsageHintBody(analysis),
      evidence: {
        level: analysis.level,
        balance: analysis.balance,
        spread: analysis.spread,
        rebalance: analysis.rebalance,
        guidance: analysis.guidance,
        preferFill: analysis.preferFill,
        easeOff: analysis.easeOff,
        footnote: analysis.paceLabel,
        slots: notes,
      },
    },
  ]
}