import { cx } from './cx'

/**
 * The sliding part of an on/off switch. Put it inside a button with
 * `role="switch"` and `aria-checked`.
 */
export function SwitchTrack({ on, size = 'md', className }: { on: boolean; size?: 'sm' | 'md'; className?: string }) {
  return (
    <span aria-hidden="true" className={cx('ui-switch', `ui-switch-${size}`, on && 'ui-on', className)}>
      <span className="ui-switch-knob" />
    </span>
  )
}
