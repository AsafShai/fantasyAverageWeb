import { GUESS_FILL } from '../../ui/tones'

const SWATCH = (className: string) => (
  <span className={`inline-block h-3 w-3 rounded shrink-0 border border-black/10 dark:border-white/10 ${className}`} />
)

/** Green / amber / gray key for the Poeltl-style guess grid. */
export default function WhoAmIFeedbackLegend() {
  return (
    <div
      className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-2xs text-muted mb-2"
      role="group"
      aria-label="Clue color legend"
    >
      <span className="inline-flex items-center gap-1.5">
        {SWATCH(GUESS_FILL.match)} Match
      </span>
      <span className="inline-flex items-center gap-1.5">
        {SWATCH(GUESS_FILL.close)} Close
      </span>
      <span className="inline-flex items-center gap-1.5">
        {SWATCH('bg-track')} Wrong
      </span>
      <span className="hidden sm:inline">↑↓ = higher / lower</span>
    </div>
  )
}
