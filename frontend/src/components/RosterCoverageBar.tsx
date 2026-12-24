import { coverageBarPlayingSplit } from '../utils/rosterCoverage'
import { B2B_FILL } from '../ui/tones'

export function RosterCoverageBar({
  rosterSize,
  count,
  b2bCount,
  className = '',
}: {
  rosterSize: number
  count: number
  b2bCount: number
  className?: string
}) {
  const { totalPct, b2bInsidePct, nonB2bInsidePct } = coverageBarPlayingSplit(rosterSize, count, b2bCount)
  const allB2b = count > 0 && b2bCount >= count

  return (
    <div className={`relative h-full w-6 overflow-hidden rounded-t bg-chip-blue ${className}`.trim()}>
      {totalPct > 0 ? (
        <div
          className={`absolute inset-x-0 bottom-0 overflow-hidden ${allB2b ? `rounded-t ${B2B_FILL}` : 'rounded-t bg-accent'}`}
          style={{ height: `${totalPct}%` }}
        >
          {!allB2b && b2bInsidePct > 0 ? (
            <div
              className={`absolute inset-x-0 bottom-0 border-t border-on-chip-blue/30 ${B2B_FILL}`}
              style={{ height: `${b2bInsidePct}%` }}
            />
          ) : null}
          {!allB2b && nonB2bInsidePct > 0 ? (
            <div className="absolute inset-x-0 top-0 bg-accent" style={{ height: `${nonB2bInsidePct}%` }} />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
