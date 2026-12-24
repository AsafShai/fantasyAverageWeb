import type { InputHTMLAttributes, Ref, SelectHTMLAttributes } from 'react'
import { cx } from './cx'

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  ref?: Ref<HTMLSelectElement>
}

/** Native dropdown in the site's field look. */
export function Select({ className, ...rest }: SelectProps) {
  return <select className={cx('ui-field', className)} {...rest} />
}

interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  ref?: Ref<HTMLInputElement>
}

/** Text, search, number and date input in the site's field look. */
export function TextInput({ className, ...rest }: TextInputProps) {
  return <input className={cx('ui-field', className)} {...rest} />
}

type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { ref?: Ref<HTMLInputElement> }

/** Tick box. It shows the browser's own box; `className` sets its size (h-4 w-4). An on/off setting is a `SwitchTrack`. */
export function Checkbox(props: CheckboxProps) {
  return <input type="checkbox" {...props} />
}
