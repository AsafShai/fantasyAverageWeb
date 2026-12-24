import type { ButtonHTMLAttributes, Ref } from 'react'
import { cx } from './cx'

interface ToggleProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  on: boolean
  /**
   * joined: options touching each other in one bordered box, blue when on.
   * outline: separate small buttons, blue when on. tray: options on a grey
   * tray, white when on. tabs: options on a white card, blue when on.
   * pill: round options, blue when on.
   */
  look?: 'joined' | 'outline' | 'tray' | 'tabs' | 'pill'
  ref?: Ref<HTMLButtonElement>
}

/** One on/off option of a filter or view switch. */
export function Toggle({ on, look = 'joined', className, type = 'button', ...rest }: ToggleProps) {
  const said = rest.role !== undefined || rest['aria-current'] !== undefined
  return (
    <button
      type={type}
      aria-pressed={said ? undefined : on}
      className={cx('ui-toggle', `ui-toggle-${look}`, on && 'ui-on', className)}
      {...rest}
    />
  )
}
