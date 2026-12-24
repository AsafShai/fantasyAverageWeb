import type { ButtonHTMLAttributes } from 'react'
import { Link, type LinkProps } from 'react-router'
import { cx } from './cx'

/**
 * The name in a row that opens a page as a whole. The row keeps its `onClick`
 * for the mouse; this link is what the keyboard and a screen reader use. It
 * looks like the text it wraps.
 */
export function RowLink({ className, onClick, ...rest }: LinkProps) {
  return <Link className={cx('ui-row-link', className)} onClick={event => { event.stopPropagation(); onClick?.(event) }} {...rest} />
}

/** The same for a row that opens or picks something on the page. */
export function RowButton({ className, onClick, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cx('ui-row-link', className)} onClick={event => { event.stopPropagation(); onClick?.(event) }} {...rest} />
}
