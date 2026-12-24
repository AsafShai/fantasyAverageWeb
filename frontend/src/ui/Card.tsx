import type { HTMLAttributes, Ref } from 'react'
import { cx } from './cx'

interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'article' | 'aside'
  /** panel: outline and light shadow. raised: outline and deeper shadow. soft: shadow only. outlined: outline only. */
  look?: 'panel' | 'raised' | 'soft' | 'outlined'
  ref?: Ref<HTMLElement & HTMLDivElement>
}

/** White rounded panel. Padding is up to the caller (usually `p-4 sm:p-6`). */
export function Card({ as: Tag = 'div', look = 'panel', className, ...rest }: CardProps) {
  return <Tag className={cx('ui-card', `ui-card-${look}`, className)} {...rest} />
}
