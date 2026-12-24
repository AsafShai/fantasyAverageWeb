import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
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

interface ClearableSelectButtonProps extends SelectButtonProps {
  /** Shows the ✕; called when it is pressed. */
  onClear?: () => void
  /** What the ✕ does, for screen readers: "Clear teams". */
  clearLabel: string
  clearClassName?: string
  /** The arrow, after the ✕. */
  caret: ReactNode
}

/**
 * SelectButton with a ✕ inside. The two are separate buttons side by side in one
 * frame, so each can be reached; pressing anywhere else in the frame opens the list.
 */
export function ClearableSelectButton({
  active = false, className, type = 'button', onClear, clearLabel, clearClassName, caret, children, ...rest
}: ClearableSelectButtonProps) {
  return (
    <div className={cx('ui-select-btn ui-select-split', active && 'ui-on', className)}>
      <button type={type} className="ui-select-open" {...rest}>{children}</button>
      {onClear && (
        <button type="button" aria-label={clearLabel} className={cx('ui-select-clear', clearClassName)} onClick={onClear}>✕</button>
      )}
      {caret}
    </div>
  )
}
