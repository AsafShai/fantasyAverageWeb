import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ClearableSelectButton, useClickAway, useOpenFocus, Checkbox } from '../../ui'

interface MultiSelectFilterProps {
  label: string
  options: string[]
  selected: string[]
  onChange: (values: string[]) => void
}

export default function MultiSelectFilter({ label, options, selected, onChange }: MultiSelectFilterProps) {
  const [open, setOpen] = useState(false)
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 })
  const wrapperRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const menuRef = useRef<HTMLDivElement>(null)

  const positionMenu = () => {
    const rect = wrapperRef.current?.firstElementChild?.getBoundingClientRect()
    if (!rect) return
    setMenuPos({ top: rect.bottom + window.scrollY + 4, left: rect.right + window.scrollX - 176 })
  }

  useClickAway([wrapperRef, menuRef], () => setOpen(false), { open })
  useOpenFocus(menuRef, open)
  useEffect(() => {
    if (!open) return
    positionMenu()
    window.addEventListener('resize', positionMenu)
    window.addEventListener('scroll', positionMenu, true)
    return () => {
      window.removeEventListener('resize', positionMenu)
      window.removeEventListener('scroll', positionMenu, true)
    }
  }, [open])

  const toggle = (option: string) => {
    if (selected.includes(option)) {
      onChange(selected.filter(o => o !== option))
    } else {
      onChange([...selected, option])
    }
  }

  const buttonLabel =
    selected.length === 0
      ? `All ${label}`
      : selected.length === 1
        ? selected[0]
        : `${selected.length} ${label}`

  return (
    <div className="relative" ref={wrapperRef}>
      <ClearableSelectButton active={selected.length > 0}
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClear={selected.length > 0 ? () => onChange([]) : undefined}
        clearLabel={`Clear ${label} filter`}
        clearClassName="text-focus hover:text-accent"
        caret={
          <svg aria-hidden="true" className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        }
        className={`gap-1.5 rounded-md bg-transparent py-1 text-2xs ${selected.length > 0 ? 'text-link-strong' : 'text-muted'}`}
      >
        <span>{buttonLabel}</span>
      </ClearableSelectButton>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="group"
            aria-label={label}
            tabIndex={-1}
            style={{ position: 'fixed', top: menuPos.top, left: menuPos.left }}
            className="z-50 outline-none max-h-60 w-44 overflow-y-auto rounded-md border border-line bg-surface shadow-lg"
          >
            {options.map(option => (
              <label
                key={option}
                className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-xs text-ink-3 hover:bg-row-blue"
              >
                <Checkbox
                  checked={selected.includes(option)}
                  onChange={() => toggle(option)}
                  className="accent-focus"
                />
                {option}
              </label>
            ))}
          </div>,
          document.body,
        )}
    </div>
  )
}
