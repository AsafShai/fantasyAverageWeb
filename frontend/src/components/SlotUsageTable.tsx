import { useMemo } from 'react'
import type { SlotUsage } from '../types/api'
import {
  SLOT_NAMES,
  SLOT_CAPS,
  formatCap,
  formatSlotNumber,
  projectSlot,
  slotStatus,
  type PaceContext,
  type SlotName,
} from '../utils/slotProjection'
import { analyzeSlotUsage, paceBarLevel, projectedShortBarLevel } from '../utils/slotUsageAnalysis'
import SlotUsageGuidanceBlock from './SlotUsageGuidanceBlock'
import { SLOT_BALANCE_PANEL_CLASS } from './slotBalanceStyles'
import { Heading, Table } from '../ui'
import { B2B_FILL, SOFT_BLUE_FILL } from '../ui/tones'

interface SlotUsageTableProps {
  slotUsage: Record<string, SlotUsage>
  avgPace?: number | null
  gameDaysLeft?: number | null
  gameDaysElapsed?: number | null
  /** Inside a collapsible — skip card chrome and duplicate heading. */
  embedded?: boolean
  /** Per slot, tonight's marker beside the Used number ("+1 live" / "+1 tonight"). */
  tonightNote?: (slot: string) => string | null
}

type GapTone = 'neutral' | 'short' | 'lost'

const TRACK_TONE: Record<GapTone, string> = {
  neutral: 'bg-sunken-2',
  short: 'bg-chip-orange',
  lost: 'bg-chip-rose',
}

const NOTE_TONE: Record<GapTone, string> = {
  neutral: 'text-caution-strong',
  short: 'text-caution-strong',
  lost: 'text-bad',
}

const VALUE_TONE: Record<GapTone, string> = {
  neutral: 'text-ink',
  short: 'text-ink',
  lost: 'text-bad',
}

/** High contrast on orange/red pace bars — not the same hue as the fill. */
const PACE_NOTE_ON_BAR = 'text-ink'

const FILL_CLASS = {
  default: SOFT_BLUE_FILL,
  warn: B2B_FILL,
  red: 'bg-bad-solid',
} as const

const TRACK_PACE: Record<'warn' | 'red', string> = {
  warn: 'bg-chip-orange',
  red: 'bg-chip-rose',
}

interface ValueCellProps {
  value: number | null
  cap: number
  tone: GapTone
  note: string | null
  noteClassName?: string
  /** Tint fill/track (Used = pace; Projected = games short of cap). */
  paceBar?: 'on' | 'warn' | 'red'
  /** Small green marker before the number (tonight's games). */
  delta?: string | null
}

/**
 * The track is the cap and the fill is the value, so the empty part of the track is
 * the gap — tinted by what kind of gap it is. The number sits at the end of the track
 * rather than beside it, which is what keeps the two reading as one object.
 */
function ValueCell({ value, cap, tone, note, noteClassName, paceBar, delta }: ValueCellProps) {
  const width = value === null ? 0 : Math.max(0, Math.min(100, (value / cap) * 100))
  const trackClass =
    paceBar === 'red' || paceBar === 'warn'
      ? TRACK_PACE[paceBar]
      : TRACK_TONE[tone]
  const fillClass =
    paceBar === 'red' ? FILL_CLASS.red : paceBar === 'warn' ? FILL_CLASS.warn : FILL_CLASS.default
  return (
    <td className="relative px-1.5 py-1.5 text-right align-middle sm:px-2 sm:py-2">
      <span className={`absolute inset-y-1 left-1 right-1 overflow-hidden rounded ${trackClass}`}>
        <span className={`absolute inset-y-0 left-0 rounded-l ${fillClass}`} style={{ width: `${width}%` }} />
      </span>
      <span className={`relative block text-compact font-extrabold tabular-nums sm:text-[14.5px] ${VALUE_TONE[tone]}`}>
        {delta && (
          <span className="mr-1 text-2xs font-semibold text-good" data-testid="slot-tonight">{delta}</span>
        )}
        {formatSlotNumber(value)}
      </span>
      <span
        className={`relative block text-4xs font-semibold leading-tight sm:text-3xs ${
          note ? (noteClassName ?? NOTE_TONE[tone]) : 'text-transparent'
        }`}
      >
        {note ?? ' '}
      </span>
    </td>
  )
}

function HeadCell({ label, gloss }: { label: string; gloss: string }) {
  return (
    <th scope="col" className="px-1.5 pb-1.5 text-right text-3xs font-bold uppercase tracking-wider text-faint sm:px-2">
      {label}
      <span className="block text-4xs font-semibold normal-case tracking-normal text-faint">
        {gloss}
      </span>
    </th>
  )
}

export default function SlotUsageTable({
  slotUsage,
  avgPace,
  gameDaysLeft,
  gameDaysElapsed,
  embedded = false,
  tonightNote,
}: SlotUsageTableProps) {
  const pace = useMemo(
    (): PaceContext => ({ avgPace, gameDaysLeft, gameDaysElapsed }),
    [avgPace, gameDaysLeft, gameDaysElapsed],
  )
  const analysis = useMemo(() => analyzeSlotUsage(slotUsage, pace), [slotUsage, pace])
  const analysisBySlot = useMemo(() => new Map(analysis.rows.map(r => [r.slot, r])), [analysis.rows])
  const rows = SLOT_NAMES.map(slot => {
    const usage = slotUsage[slot]
    const analyzed = analysisBySlot.get(slot as SlotName)
    const projection =
      analyzed?.projection ?? (usage ? projectSlot(usage.games_used, slot as SlotName, pace) : null)
    const status =
      analyzed?.status ?? (projection ? slotStatus(projection, slot as SlotName, pace) : null)
    return { slot, projection, status, analyzed }
  })
  const numericPace = typeof avgPace === 'number' && avgPace > 0 ? avgPace : null

  const meta = (
    <p className="text-2xs tabular-nums text-faint">
      {typeof gameDaysLeft === 'number' && (
        <>
          <span className="font-bold text-ink-4">{gameDaysLeft}</span> game days left
        </>
      )}
      {typeof gameDaysLeft === 'number' && numericPace !== null && ' · '}
      {numericPace !== null && (
        <>
          NBA pace <span className="font-bold text-ink-4">{numericPace.toFixed(1)}</span>
        </>
      )}
    </p>
  )

  return (
    <div className={embedded ? '' : 'rounded-lg bg-surface p-4 shadow sm:p-6'}>
      {embedded ? null : (
        <div className="flex flex-col gap-1 pb-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
          <Heading size="card" className="sm:text-xl">Slot usage</Heading>
          {meta}
        </div>
      )}

      {analysis.balance && (
        <div
          role="status"
          data-testid="slot-usage-alert"
          className={`mb-3 rounded-lg border px-3 py-2.5 ${SLOT_BALANCE_PANEL_CLASS[analysis.balance.level]}`}
        >
          <SlotUsageGuidanceBlock
            balance={analysis.balance}
            plan={analysis.guidance}
            variant="alert"
          />
        </div>
      )}

      <Table aria-label="Lineup slot use" size="own" head="own" box={false} className="w-full">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className="pb-1.5 text-left text-3xs font-bold uppercase tracking-wider text-faint">
              Slot
            </th>
            <HeadCell label="Used" gloss="games played" />
            <HeadCell label="Projected" gloss="season finish" />
            <HeadCell label="Max" gloss="most still possible" />
          </tr>
        </thead>
        <tbody>
          {rows.map(({ slot, projection, status, analyzed }) => {
            const cap = SLOT_CAPS[slot as SlotName]
            const lost = status?.lost ?? null
            const short = status?.short ?? null
            const behind = analyzed?.behindGames ?? status?.behindPace ?? null
            const ahead = analyzed?.aheadGames ?? null
            const usedNote =
              behind != null
                ? `${formatSlotNumber(behind)} behind pace`
                : ahead != null
                  ? `${formatSlotNumber(ahead)} ahead of pace`
                  : null
            const usedBar = paceBarLevel(behind, ahead)
            const projectedBar = projectedShortBarLevel(short, slot as SlotName)
            const projectedNote = short === null ? null : `${formatSlotNumber(short)} short`
            const projectedNoteClass =
              projectedNote == null
                ? undefined
                : projectedBar !== 'on'
                  ? PACE_NOTE_ON_BAR
                  : NOTE_TONE.short
            const usedNoteClass =
              usedBar !== 'on'
                ? PACE_NOTE_ON_BAR
                : behind != null
                  ? NOTE_TONE.neutral
                  : ahead != null
                    ? 'text-good-strong'
                    : 'text-transparent'
            const rowHighlight =
              analysis.level !== 'none' && analyzed && analyzed.severity > 0
                ? 'bg-chip-orange/40'
                : ''
            return (
              <tr key={slot} className={`border-b border-line-soft last:border-0 ${rowHighlight}`}>
                <th scope="row" className="py-1.5 pr-1 text-left align-middle sm:py-2">
                  <span className="block text-compact font-extrabold tracking-wide text-ink-4">{slot}</span>
                  <span className="block text-3xs font-semibold tabular-nums text-faint">
                    /{formatCap(slot)}
                  </span>
                </th>
                <ValueCell
                  value={projection?.usedTotal ?? null}
                  cap={cap}
                  tone="neutral"
                  note={usedNote}
                  noteClassName={usedNote ? usedNoteClass : undefined}
                  paceBar={usedBar}
                  delta={tonightNote?.(slot) ?? null}
                />
                <ValueCell
                  value={projection?.estimatedRounded ?? null}
                  cap={cap}
                  tone="neutral"
                  note={projectedNote}
                  noteClassName={projectedNoteClass}
                  paceBar={projectedBar}
                />
                <ValueCell
                  value={projection?.maxGamesTotal ?? null}
                  cap={cap}
                  tone={lost === null ? 'neutral' : 'lost'}
                  note={lost === null ? null : `${formatSlotNumber(lost)} lost`}
                />
              </tr>
            )
          })}
        </tbody>
      </Table>
    </div>
  )
}
