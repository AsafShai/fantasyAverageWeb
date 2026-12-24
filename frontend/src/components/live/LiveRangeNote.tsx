import { liveMoment, type LiveBlock } from '../../utils/live'

const TONE = {
  live: 'bg-tint-emerald text-on-chip-emerald border-line-emerald',
  final: 'bg-tint-amber text-on-chip-amber border-line-amber',
  official: 'bg-tint-blue text-on-chip-blue border-line-blue',
}

/** The strip under a date range that ends today (replaces the "closest available data" note there). */
export default function LiveRangeNote({ live, text, className = 'px-6 py-2 border-b' }: { live?: LiveBlock | null; text: string; className?: string }) {
  const tone = liveMoment(live) ?? 'official'
  return (
    <div data-testid="live-range-note" className={`${className} text-sm ${TONE[tone]}`}>
      {text}
    </div>
  )
}
