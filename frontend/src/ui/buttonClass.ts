import { cx } from './cx'

export interface ButtonLook {
  /**
   * primary: the main action. outline: everything next to it. raised: stands on
   * the page background. ghost: icons and quiet actions. danger: destroys
   * something. on-dark: sits on a coloured bar. link: reads as a text link.
   * plain: brings its own colours; only focus and disabled are shared.
   */
  variant?: 'primary' | 'outline' | 'raised' | 'ghost' | 'danger' | 'on-dark' | 'link' | 'plain'
  /** touch is at least 44px high; icon is a 40px square; bare leaves
   * the shape to `className`. Links have no size. */
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'touch' | 'icon' | 'bare'
}

/** The button look for something that is not a <button>, such as a <Link>. */
export function buttonClass({ variant = 'outline', size = 'sm' }: ButtonLook = {}, className?: string) {
  return cx('ui-btn', `ui-btn-${variant}`, variant !== 'link' && `ui-btn-${size}`, className)
}
