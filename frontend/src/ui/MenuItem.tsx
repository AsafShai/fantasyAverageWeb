import type { ButtonHTMLAttributes, Ref } from 'react'
import { cx } from './cx'

interface MenuItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** The chosen option of a dropdown. */
  on?: boolean
  ref?: Ref<HTMLButtonElement>
}

/** Full-width row of a dropdown or suggestion list. */
export function MenuItem({ on = false, className, type = 'button', ...rest }: MenuItemProps) {
  return <button type={type} className={cx('ui-menu-item', on && 'ui-on', className)} {...rest} />
}
