import { useRef } from 'react'
import { arrowKeys } from './arrowKeys'
import { BottomSheet } from './BottomSheet'
import { useSheetHistory } from './useSheetHistory'

export interface SelectOption<T extends string> {
  value: T
  label: string
  /** Optional small image before the label (a team logo, or a player headshot). */
  image?: string
  /** Crop `image` as a circular headshot. Logos stay rectangular. */
  roundImage?: boolean
}

function OptionImage({ src, round }: { src: string; round?: boolean }) {
  return <img className={`mr-opt-img${round ? ' mr-opt-img-round' : ''}`} src={src} alt="" width={24} height={24} loading="lazy" decoding="async" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} />
}

const LIST_KEYS = arrowKeys({ items: '[role="option"]' })

interface SelectSheetProps<T extends string> {
  /** Sheet heading and accessible name, e.g. "Team". */
  label: string
  options: readonly SelectOption<T>[]
  value: T
  onChange: (value: T) => void
  /** Button text when it should differ from the selected option's label. */
  display?: string
  wide?: boolean
  /** Unique per page; used for the history entry so back closes the list. */
  id?: string
}

/**
 * Select button that opens a bottom-sheet list (replaces native <select> on
 * phones: bigger rows, one tap to pick, back button closes it).
 */
export function SelectSheet<T extends string>({ label, options, value, onChange, display, wide = false, id }: SelectSheetProps<T>) {
  const sheet = useSheetHistory(`select:${id ?? label}`)
  const chosen = useRef<HTMLButtonElement>(null)
  const current = options.find((o) => o.value === value)
  return (
    <>
      <button
        type="button"
        className={`mr-select ${wide ? 'mr-wide' : ''}`.trim()}
        aria-haspopup="listbox"
        aria-expanded={sheet.open}
        aria-label={`${label}: ${display ?? current?.label ?? ''}`}
        onClick={sheet.show}
      >
        {display === undefined && current?.image && <OptionImage key={current.image} src={current.image} round={current.roundImage} />}
        <span className="mr-select-label">{display ?? current?.label ?? label}</span>
        <span className="mr-caret" aria-hidden="true">▾</span>
      </button>
      <BottomSheet
        open={sheet.open}
        onClose={sheet.hide}
        title={label}
        initialFocus={chosen}
        action={<button type="button" className="mr-link" onClick={sheet.hide}>Done</button>}
      >
        <div role="listbox" aria-label={label} onKeyDown={LIST_KEYS}>
          {options.map((o) => (
            <button
              key={o.value}
              ref={o.value === value ? chosen : undefined}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className={o.image ? 'mr-opt mr-opt-has-img' : 'mr-opt'}
              onClick={() => {
                onChange(o.value)
                sheet.hide()
              }}
            >
              {o.image && <OptionImage src={o.image} round={o.roundImage} />}
              {o.label}
            </button>
          ))}
        </div>
      </BottomSheet>
    </>
  )
}
