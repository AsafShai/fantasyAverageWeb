import { useState } from 'react'

export function MinimumMinutesInput({ value, onChange, label = 'Minimum minutes' }: { value: number; onChange: (minutes: number) => void; label?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const step = (amount: number) => {
    setDraft(null)
    onChange(Math.max(0, value + amount))
  }
  const stepButton = 'grid min-h-9 w-8 place-items-center rounded-lg text-base font-semibold leading-none text-gray-700 hover:bg-gray-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 disabled:text-gray-400 disabled:hover:bg-transparent dark:text-gray-200 dark:hover:bg-gray-800 dark:disabled:text-gray-600 dark:disabled:hover:bg-transparent'
  return (
    <div className={`inline-flex items-center gap-1 rounded-[11px] border ps-2 text-xs font-medium ${
      value > 0
        ? 'border-blue-300 bg-blue-50/60 text-blue-700 dark:border-blue-700 dark:bg-blue-950/30 dark:text-blue-300'
        : 'border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300'
    }`}>
      <span className="whitespace-nowrap" aria-hidden="true">Min minutes</span>
      <div className="flex items-center">
        <button type="button" className={stepButton} aria-label={`Decrease ${label.toLowerCase()}`} disabled={value === 0} onClick={() => step(-1)}>−</button>
        <input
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
          className="h-7 w-9 rounded-md border border-gray-200 bg-white text-center text-base font-semibold text-gray-900 tabular-nums [appearance:textfield] focus-visible:outline-2 focus-visible:outline-blue-500 sm:text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button type="button" className={stepButton} aria-label={`Increase ${label.toLowerCase()}`} onClick={() => step(1)}>+</button>
      </div>
    </div>
  )
}
