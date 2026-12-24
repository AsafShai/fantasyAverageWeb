import { SwitchTrack, Button } from '../../ui'

/** Pill + iOS-style switch for streak games’ auto-advance between rounds. */
export default function AutoNextToggle({
  checked,
  onChange,
  label,
  compact = false,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  /** e.g. "Auto next (3s)" */
  label: string
  /** Toolbar row: flat row with smaller switch */
  compact?: boolean
}) {
  if (compact) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className="mg-auto-next mg-auto-next--compact inline-flex items-center gap-2 rounded-lg px-0.5 py-0.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
      >
        <span className="truncate text-xs font-medium text-ink-3">{label}</span>
        <SwitchTrack on={checked} className="mg-auto-next__track" />
      </button>
    )
  }

  return (
    <Button variant="plain" size="bare"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`mg-auto-next inline-flex items-center gap-3 rounded-full border px-3 py-2 text-left ${
        checked
          ? 'border-line-blue bg-tint-blue'
          : 'border-line bg-sunken hover:bg-sunken-2'
      }`}
    >
      <span className="text-sm font-medium text-ink-2">{label}</span>
      <SwitchTrack on={checked} className="mg-auto-next__track" />
    </Button>
  )
}
