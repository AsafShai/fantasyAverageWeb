import type { HTMLAttributes } from 'react'
import { cx } from './cx'

interface PhoneNoticeProps extends HTMLAttributes<HTMLParagraphElement> {
  tone?: 'warning' | 'error'
}

/** Tinted one-paragraph message on a phone page. */
export function PhoneNotice({ tone = 'warning', className, ...rest }: PhoneNoticeProps) {
  return <p className={cx('ui-phone-notice', `ui-phone-notice-${tone}`, className)} {...rest} />
}
