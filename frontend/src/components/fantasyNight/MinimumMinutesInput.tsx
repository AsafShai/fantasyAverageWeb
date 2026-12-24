import { useState } from 'react'
import { TextInput } from '../../ui'

export function MinimumMinutesInput({ value, onChange, label = 'Minimum minutes' }: { value: number; onChange: (minutes: number) => void; label?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const step = (amount: number) => {
    setDraft(null)
    onChange(Math.max(0, value + amount))
  }
  const stepButton = 'grid min-h-9 w-8 place-items-center rounded-lg text-base font-semibold leading-none text-ink-3 hover:bg-sunken-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus disabled:text-faint disabled:hover:bg-transparent dark:disabled:hover:bg-transparent'
  return (
    <div className={`inline-flex items-center gap-1 rounded-[11px] border ps-2 text-xs font-medium ${
      value > 0
        ? 'border-line-blue-strong bg-selected text-link-strong'
        : 'border-line text-ink-4'
    }`}>
      <span className="whitespace-nowrap" aria-hidden="true">Min minutes</span>
      <div className="flex items-center">
        <button type="button" className={stepButton} aria-label={`Decrease ${label.toLowerCase()}`} disabled={value === 0} onClick={() => step(-1)}>−</button>
        <TextInput
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          aria-label={label}
          value={draft ?? value}
          onChange={event => {
            const { value: text, valueAsNumber } = event.currentTarget
            setDraft(text)
            onChange(Number.isFinite(valueAsNumber) ? Math.max(0, Math.trunc(valueAsNumber)) : 0)
          }}
          onBlur={() => setDraft(null)}
          onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
          className="h-7 w-9 rounded-md border border-line bg-field text-center text-base font-semibold text-ink tabular-nums [appearance:textfield] focus-visible:outline-2 focus-visible:outline-focus sm:text-sm [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button type="button" className={stepButton} aria-label={`Increase ${label.toLowerCase()}`} onClick={() => step(1)}>+</button>
      </div>
    </div>
  )
}
