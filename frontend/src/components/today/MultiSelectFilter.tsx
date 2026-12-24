import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { SelectButton, useClickAway, Checkbox } from '../../ui'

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
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const positionMenu = () => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    setMenuPos({ top: rect.bottom + window.scrollY + 4, left: rect.right + window.scrollX - 176 })
  }

  useClickAway([wrapperRef, menuRef], () => setOpen(false), { open })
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
      <SelectButton active={selected.length > 0}
        ref={buttonRef}
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`gap-1.5 rounded-md bg-transparent py-1 text-2xs ${selected.length > 0 ? 'text-link-strong' : 'text-muted'}`}
      >
        <span>{buttonLabel}</span>
        {selected.length > 0 && (
          <span
            role="button"
            tabIndex={0}
            aria-label={`Clear ${label} filter`}
            className="text-focus hover:text-accent"
            onClick={e => {
              e.stopPropagation()
              onChange([])
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation()
                onChange([])
              }
            }}
          >
            ✕
          </span>
        )}
        <svg className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </SelectButton>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-multiselectable="true"
            style={{ position: 'fixed', top: menuPos.top, left: menuPos.left }}
            className="z-50 max-h-60 w-44 overflow-y-auto rounded-md border border-line bg-surface shadow-lg"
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
