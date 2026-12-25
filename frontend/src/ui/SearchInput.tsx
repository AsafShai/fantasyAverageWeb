import { useRef } from 'react'
import { Button } from './Button'
import { clearOnEscape } from './clearOnEscape'
import { cx } from './cx'
import { TextInput } from './Fields'

interface SearchInputProps {
  value: string
  onChange: (value: string) => void
  placeholder: string
  label: string
  /** Look of the field itself, e.g. its height. */
  inputClassName?: string
  className?: string
}

/** Search field with its magnifier and a clear button. Escape clears it. Phone pages use `FilterSearchInput`. */
export function SearchInput({ value, onChange, placeholder, label, inputClassName, className }: SearchInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <div className={cx('relative', className)}>
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint">
        <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 1 0 3.4 9.83l3.64 3.63a.75.75 0 1 0 1.06-1.06l-3.63-3.64A5.5 5.5 0 0 0 9 3.5ZM5 9a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z" clipRule="evenodd" />
      </svg>
      <TextInput
        ref={inputRef}
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => clearOnEscape(e, value, onChange)}
        className={cx('w-full rounded-lg py-2 pl-9 pr-9 shadow-sm placeholder:text-faint focus:ring-2 [&::-webkit-search-cancel-button]:hidden', inputClassName)}
      />
      {value && (
        <Button
          variant="ghost"
          size="bare"
          aria-label="Clear search"
          onClick={() => { onChange(''); inputRef.current?.focus() }}
          className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center text-faint hover:text-ink-4"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
            <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
          </svg>
        </Button>
      )}
    </div>
  )
}
