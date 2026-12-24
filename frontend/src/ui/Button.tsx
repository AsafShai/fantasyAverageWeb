import type { ButtonHTMLAttributes, Ref } from 'react'
import { buttonClass, type ButtonLook } from './buttonClass'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonLook {
  ref?: Ref<HTMLButtonElement>
}

/** Desktop button. For a link that looks like one, use `buttonClass()`. */
export function Button({ variant, size, className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass({ variant, size }, className)} {...rest} />
}
