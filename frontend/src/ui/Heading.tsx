import type { HTMLAttributes } from 'react'
import { cx } from './cx'

interface HeadingProps extends HTMLAttributes<HTMLHeadingElement> {
  as?: 'h1' | 'h2' | 'h3' | 'h4'
  /** hero and page are for the page's h1; label is the small grey capitals. */
  size?: 'hero' | 'page' | 'section' | 'card' | 'base' | 'small' | 'label'
  /** The blue-to-purple page title. */
  brand?: boolean
}

/** Page, section and card titles. */
export function Heading({ as: Tag = 'h2', size = 'section', brand = false, className, ...rest }: HeadingProps) {
  return <Tag className={cx('ui-heading', brand && 'ui-heading-brand', `ui-heading-${size}`, className)} {...rest} />
}
