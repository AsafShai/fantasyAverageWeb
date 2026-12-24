import type { ButtonHTMLAttributes, Ref } from 'react'
import { cx } from './cx'

interface SelectButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** A choice is made: the border turns blue. */
  active?: boolean
  ref?: Ref<HTMLButtonElement>
}

/** Button that opens a list the page draws itself. For a plain list use `Select`. */
export function SelectButton({ active = false, className, type = 'button', ...rest }: SelectButtonProps) {
  return <button type={type} className={cx('ui-select-btn', active && 'ui-on', className)} {...rest} />
}
