import { useId, useRef, useState, type ReactNode } from 'react'
import { cx } from './cx'
import { SelectButton } from './SelectButton'
import { useClickAway } from './useClickAway'

export interface SearchMenuOption {
  key: string
  label: ReactNode
  selected: boolean
}

interface SearchMenuProps<T extends SearchMenuOption> {
  /** What is picked now, on the button. */
  summary: ReactNode
  /** Shows ✕ and the blue border; called when ✕ is pressed. */
  onClear?: () => void
  /** "NBA teams": names the list, the search box and the ✕. */
  name: string
  placeholder: string
  /** The rows that match what is typed. */
  options: (query: string) => T[]
  onPick: (option: T) => void
  /** Several can be picked, so the list stays open. */
  multiple?: boolean
  empty?: string
  className?: string
}

/** Desktop button that opens a searchable list. On a phone use `SelectSheet`. */
export function SearchMenu<T extends SearchMenuOption>({
  summary, onClear, name, placeholder, options, onPick, multiple = false, empty = 'No matches', className,
}: SearchMenuProps<T>) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const listId = useId()
  useClickAway(root, () => setOpen(false), { open })
  const rows = open ? options(query) : []

  return (
    <div className="relative" ref={root}>
      <SelectButton
        active={onClear !== undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setOpen(current => !current)
          setQuery('')
        }}
        className={cx('min-w-[9.5rem] max-w-[16rem]', className)}
      >
        <span className="min-w-0 flex-1 truncate">{summary}</span>
        {onClear && (
          <span
            role="button"
            tabIndex={0}
            aria-label={`Clear ${name}`}
            className="text-focus hover:text-accent-hover"
            onClick={event => {
              event.stopPropagation()
              onClear()
            }}
            onKeyDown={event => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              event.stopPropagation()
              onClear()
            }}
          >
            ✕
          </span>
        )}
        <span aria-hidden="true" className="text-faint">▾</span>
      </SelectButton>
      {open && (
        <div className="absolute z-30 mt-1 w-72 overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
          <input
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder={placeholder}
            aria-label={`Search ${name}`}
            aria-controls={listId}
            className="w-full border-b border-line bg-transparent px-3 py-2 text-sm text-ink outline-none placeholder:text-faint"
          />
          <div id={listId} role="listbox" aria-label={name} aria-multiselectable={multiple || undefined} className="max-h-60 overflow-y-auto">
            {rows.length === 0 && <p className="px-3 py-2 text-sm text-faint">{empty}</p>}
            {rows.map(option => (
              <button
                key={option.key}
                type="button"
                role="option"
                aria-selected={option.selected}
                onClick={() => {
                  onPick(option)
                  if (!multiple) setOpen(false)
                }}
                className={cx(
                  'flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm',
                  option.selected ? 'bg-tint-blue font-semibold text-on-chip-blue' : 'text-ink-2 hover:bg-sunken',
                )}
              >
                {typeof option.label === 'string' ? <span className="min-w-0 truncate">{option.label}</span> : option.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
