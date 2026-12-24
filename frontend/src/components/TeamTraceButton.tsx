import { Toggle } from '../ui'

interface TeamTraceButtonProps {
  abbreviation: string
  traced: boolean
  onToggle: (abbreviation: string) => void
}

export default function TeamTraceButton({ abbreviation, traced, onToggle }: TeamTraceButtonProps) {
  return (
    <Toggle look="outline" on={traced}
      onClick={event => {
        event.stopPropagation()
        onToggle(abbreviation)
      }}
      aria-label={traced ? `Stop tracing ${abbreviation}` : `Trace ${abbreviation} across the window`} className={`font-extrabold tabular-nums tracking-wide transition-colors px-1.5 text-3xs sm:text-2xs ${
        traced
          ? 'border-accent-hover bg-accent-hover'
          : 'border-line bg-surface text-ink hover:border-accent-hover hover:bg-row-blue hover:text-accent-hover'
      }`}
    >
      {abbreviation}
    </Toggle>
  )
}
