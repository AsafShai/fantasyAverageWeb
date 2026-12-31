import type { BoxScoreGame } from '../../../types/boxScore'

/** The favorite and what it gives, e.g. "LAL -12.5". */
function spreadLabel(homeSpread: number, { away, home }: BoxScoreGame): string {
  if (homeSpread === 0) return "Pick'em"
  return `${homeSpread < 0 ? home.abbreviation : away.abbreviation} -${Math.abs(homeSpread)}`
}

/** Spread and total before tip-off, in one compact strip. */
export function GameLines({ game }: { game: BoxScoreGame }) {
  const { odds } = game
  if (!odds) return null
  return (
    <div className="mt-3 flex justify-center">
      <div role="group" aria-label="Betting lines" className="flex divide-x divide-line rounded-lg bg-sunken py-1.5 text-sm">
        {odds.home_spread != null && <Line label="Spread" value={spreadLabel(odds.home_spread, game)} />}
        {odds.total != null && <Line label="Total" value={odds.total} />}
      </div>
    </div>
  )
}

function Line({ label, value }: { label: string; value: string | number }) {
  return (
    <span className="px-3 text-muted">
      {label} <strong className="font-semibold tabular-nums text-ink">{value}</strong>
    </span>
  )
}
