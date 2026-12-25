import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { announce, useClickAway } from '../ui'

interface InfoTipProps {
  title: string
  body: string
  formula?: string
  className?: string
  /** What the button shows in place of the ⓘ, and says in place of "Explain: title". */
  children?: ReactNode
  label?: string
}

const POPOVER_WIDTH = 200
const MARGIN = 8
const NARROW_BREAKPOINT = 640

function isNarrow() {
  return window.innerWidth < NARROW_BREAKPOINT
}

export default function InfoTip({ title, body, formula, className = '', children, label = `Explain: ${title}` }: InfoTipProps) {
  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const [narrow, setNarrow] = useState(false)
  const tipId = useId()
  const triggerRef = useRef<HTMLSpanElement>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const place = () => {
    setNarrow(isNarrow())
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    const left = Math.min(
      Math.max(MARGIN, rect.right - POPOVER_WIDTH),
      window.innerWidth - POPOVER_WIDTH - MARGIN
    )
    setPos({ top: rect.bottom + 6, left })
  }

  const close = () => {
    setOpen(false)
    setPinned(false)
  }
  useClickAway(triggerRef, close, { open })
  useEffect(() => {
    if (!open) return
    // Positions the popover from the trigger's measured DOM rect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open])

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current)
  }, [])

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    // The mouse opened it on its way here (a tap on a tablet does too): the click keeps it.
    const show = !open || !pinned
    setOpen(show)
    setPinned(show)
    // The note is drawn at the end of the page, far from the button that explains it.
    if (show) announce([title, body, formula].filter(Boolean).join('. '))
  }

  const handleMouseEnter = () => {
    if (isNarrow()) return
    if (closeTimer.current) clearTimeout(closeTimer.current)
    setOpen(true)
  }

  const handleMouseLeave = () => {
    if (isNarrow() || pinned) return
    closeTimer.current = setTimeout(() => setOpen(false), 150)
  }

  return (
    <span
      ref={triggerRef}
      data-tip
      className={`relative inline-flex ${className}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <span
        role="button"
        tabIndex={0}
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        onClick={handleClick}
        onKeyDown={e => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          handleClick(e as unknown as React.MouseEvent)
        }}
        className={`relative inline-flex items-center justify-center cursor-pointer select-none before:content-[''] before:absolute before:-inset-3 ${children ? '' : 'text-faint hover:text-link'}`}
      >
        {children ?? (
          <svg aria-hidden="true" width="10" height="10" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.3" />
            <circle cx="8" cy="4.8" r="0.9" fill="currentColor" />
            <path d="M8 7.2V11.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        )}
      </span>
      {open && createPortal(
        <>
          {narrow && (
            <div
              className="fixed inset-0 bg-scrim z-[100]"
              onClick={() => { setOpen(false); setPinned(false) }}
            />
          )}
          <div
            id={tipId}
            role="tooltip"
            style={narrow ? undefined : { top: pos.top, left: pos.left, width: POPOVER_WIDTH }}
            onMouseEnter={() => { if (closeTimer.current) clearTimeout(closeTimer.current) }}
            onMouseLeave={handleMouseLeave}
            className={`normal-case font-normal z-[101] rounded-lg border border-line
              bg-surface shadow-lg p-2.5
              ${narrow
                ? 'fixed left-3 right-3 bottom-3 w-auto shadow-2xl'
                : 'fixed'}`}
          >
            {narrow && (
              <button
                type="button"
                aria-label="Close"
                onClick={() => { setOpen(false); setPinned(false) }}
                className="absolute top-1.5 right-2 text-faint text-base leading-none"
              >
                ✕
              </button>
            )}
            <div className="text-xs font-semibold text-ink mb-0.5">{title}</div>
            <div className="text-2xs leading-snug text-ink-4">{body}</div>
            {formula && (
              <div className="text-3xs font-mono text-faint mt-1">{formula}</div>
            )}
          </div>
        </>,
        document.body
      )}
    </span>
  )
}
