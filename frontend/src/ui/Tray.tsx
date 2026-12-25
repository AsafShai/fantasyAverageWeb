import type { HTMLAttributes } from 'react'
import { cx } from './cx'

/** Grey rounded box that holds a row of `<Toggle look="tray">` options. Name it with `aria-label`. */
export function Tray({ className, role, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const named = rest['aria-label'] !== undefined || rest['aria-labelledby'] !== undefined
  return <div role={role ?? (named ? 'group' : undefined)} className={cx('ui-tray', className)} {...rest} />
}
