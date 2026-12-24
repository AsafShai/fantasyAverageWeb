import type { HTMLAttributes } from 'react'
import { cx } from './cx'

/** Grey rounded box that holds a row of `<Toggle look="tray">` options. */
export function Tray({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx('ui-tray', className)} {...rest} />
}
