/** Compact label for roster schedule / who-plays rows. */
export default function BackToBackMark({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded px-1 py-px text-4xs font-bold uppercase leading-none tracking-wide text-title-amber bg-chip-amber ${className}`.trim()}
      title="Back-to-back game"
    >
      B2B
    </span>
  )
}
