import { useId, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useDismiss } from './useDismiss'

interface BottomSheetProps {
  open: boolean
  onClose: () => void
  /** Accessible name; shown as the sheet heading unless `hideTitle`. */
  title: string
  hideTitle?: boolean
  /** Right side of the heading row (e.g. "Reset" or "Done"). */
  action?: ReactNode
  /** Grey sheet background (the ☰ menu); default white. */
  sunken?: boolean
  /** Extra class on the panel (e.g. a sheet with a sticky footer). */
  className?: string
  /** What takes the focus on opening; default the sheet itself. */
  initialFocus?: RefObject<HTMLElement | null>
  children: ReactNode
}

/**
 * Bottom sheet: scrim + rounded panel from the bottom with a grabber.
 * Closes on scrim tap and Escape, holds the focus while open and gives it back,
 * and locks page scroll. Browser back closing is handled by
 * useSheetHistory (so the URL/back wiring stays outside the visual piece).
 */
export function BottomSheet({ open, ...sheet }: BottomSheetProps) {
  return open ? <OpenSheet {...sheet} /> : null
}

function OpenSheet({ onClose, title, hideTitle = false, action, sunken = false, className, initialFocus, children }: Omit<BottomSheetProps, 'open'>) {
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  useDismiss(onClose, panel, { initialFocus })

  return createPortal(
    <div className="mr-root mr-sheet-layer" style={{ background: 'var(--mr-scrim)' }}>
      <button type="button" className="mr-sheet-scrim" aria-label={`Close ${title}`} tabIndex={-1} onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={hideTitle ? undefined : titleId}
        aria-label={hideTitle ? title : undefined}
        tabIndex={-1}
        className={['mr-sheet mr-noscroll', sunken && 'mr-sunken-sheet', className].filter(Boolean).join(' ')}
      >
        <div className="mr-grabber" aria-hidden="true" />
        {!hideTitle && (
          <div className="mr-card-head">
            <h2 id={titleId} className="mr-h2">{title}</h2>
            {action}
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  )
}
