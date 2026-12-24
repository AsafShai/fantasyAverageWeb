import { useRef, type HTMLAttributes, type RefObject } from 'react'
import { cx } from './cx'
import { useOpenFocus } from './useOpenFocus'

interface PopoverProps extends HTMLAttributes<HTMLDivElement> {
  ref?: RefObject<HTMLDivElement | null>
}

/**
 * Small window next to the button that opened it; the page stays usable. Name
 * it with `aria-label`. Place it, and close it, from the caller. Opened with the
 * keyboard, it takes the focus.
 */
export function Popover({ ref, className, ...rest }: PopoverProps) {
  const own = useRef<HTMLDivElement>(null)
  const box = ref ?? own
  useOpenFocus(box)
  return <div ref={box} role="dialog" tabIndex={-1} className={cx('ui-popover', className)} {...rest} />
}
