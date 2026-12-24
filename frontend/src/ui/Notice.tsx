import type { HTMLAttributes } from 'react'
import { cx } from './cx'

interface NoticeProps extends HTMLAttributes<HTMLDivElement> {
  tone?: 'warning' | 'info'
}

/** Tinted one-paragraph message inside a page. */
export function Notice({ tone = 'warning', className, ...rest }: NoticeProps) {
  return <div className={cx('ui-notice', `ui-notice-${tone}`, className)} {...rest} />
}
