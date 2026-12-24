import type { HTMLAttributes, Ref } from 'react'
import { cx } from './cx'

interface PopoverProps extends HTMLAttributes<HTMLDivElement> {
  ref?: Ref<HTMLDivElement>
}

/**
 * Small window next to the button that opened it; the page stays usable. Name
 * it with `aria-label`. Place it, and close it, from the caller.
 */
export function Popover({ className, ...rest }: PopoverProps) {
  return <div role="dialog" className={cx('ui-popover', className)} {...rest} />
}
