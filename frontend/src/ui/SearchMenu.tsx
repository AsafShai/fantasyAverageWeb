import { useId, useRef, useState, type ReactNode } from 'react'
import { arrowKeys } from './arrowKeys'
import { clearOnEscape } from './clearOnEscape'
import { cx } from './cx'
import { ClearableSelectButton } from './SelectButton'
import { useClickAway } from './useClickAway'
import { useOpenFocus } from './useOpenFocus'

const LIST_KEYS = arrowKeys({ items: '[role="option"]' })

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
  const menu = useRef<HTMLDivElement>(null)
  const listId = useId()
  useClickAway(root, () => setOpen(false), { open })
  useOpenFocus(menu, open)
  const rows = open ? options(query) : []

  return (
    <div className="relative" ref={root}>
      <ClearableSelectButton
        active={onClear !== undefined}
        onClear={onClear}
        clearLabel={`Clear ${name}`}
        clearClassName="text-focus hover:text-accent-hover"
        caret={<span aria-hidden="true" className="text-faint">▾</span>}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => {
          setOpen(current => !current)
          setQuery('')
        }}
        className={cx('min-w-[9.5rem] max-w-[16rem]', className)}
      >
        <span className="min-w-0 flex-1 truncate">{summary}</span>
      </ClearableSelectButton>
      {open && (
        <div ref={menu} onKeyDown={LIST_KEYS} className="absolute z-30 mt-1 w-72 overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
          <input
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={event => clearOnEscape(event, query, setQuery)}
            placeholder={placeholder}
            aria-label={`Search ${name}`}
            aria-controls={listId}
            className="w-full border-b border-line bg-transparent px-3 py-2 text-sm text-ink outline-none placeholder:text-faint"
          />
          <div id={listId} role="listbox" aria-label={name} aria-multiselectable={multiple || undefined} className="max-h-60 overflow-y-auto">
            {rows.length === 0 && <p role="status" className="px-3 py-2 text-sm text-faint">{empty}</p>}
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
