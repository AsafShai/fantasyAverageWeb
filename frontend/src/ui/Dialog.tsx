import { useRef, type ReactNode, type RefObject } from 'react'
import { cx } from './cx'
import { useDismiss } from './useDismiss'

interface DialogProps {
  onClose: () => void
  /** Accessible name: the id of the title inside, or a plain label. */
  labelledBy?: string
  label?: string
  /** modal: centred, a sheet on phones. sheet: always slides from the bottom.
   * page: fills a phone screen, sits near the top on a computer. */
  look?: 'modal' | 'sheet' | 'page'
  size?: 'sm' | 'md' | 'lg' | 'xl'
  /** Raise it when it opens over another dialog, e.g. `z-[60]`. */
  layerClassName?: string
  className?: string
  /** What takes the focus on opening; default the window itself. */
  initialFocus?: RefObject<HTMLElement | null>
  children: ReactNode
}

const WIDTH = { sm: 'sm:max-w-sm', md: 'sm:max-w-md', lg: 'sm:max-w-lg', xl: 'sm:max-w-3xl' }

/** Modal window: dims the page, holds the focus, closes on Escape or a click outside. */
export function Dialog({
  onClose, labelledBy, label, look = 'modal', size = 'md', layerClassName = 'z-50', className, initialFocus, children,
}: DialogProps) {
  const panel = useRef<HTMLDivElement>(null)
  useDismiss(onClose, panel, { initialFocus })
  const sheet = look === 'sheet'
  const modal = look === 'modal'
  return (
    <div
      className={cx('fixed inset-0 flex bg-scrim', look === 'page' ? 'items-start justify-center md:pt-16' : 'items-end', modal && 'justify-center sm:items-center sm:px-4', layerClassName)}
      onClick={onClose}
    >
      <div
        ref={panel}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={label}
        className={cx('ui-dialog', `ui-dialog-${look}`, modal && WIDTH[size], className)}
        onClick={(e) => e.stopPropagation()}
      >
        {sheet && <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-track-3" />}
        {children}
      </div>
    </div>
  )
}
