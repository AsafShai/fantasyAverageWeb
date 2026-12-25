import { useRef, type ButtonHTMLAttributes } from 'react'
import { cx } from './cx'
import { useSortSpoken } from './useSortSpoken'

interface SortButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'dir'> {
  /** The order when this is the column sorted by, else null. */
  dir: 'asc' | 'desc' | null
}

/**
 * The button of a sorting header whose cell the page draws itself. It looks like
 * plain text. Give the `<th>` around it `ariaSort(dir)`; a new table uses `SortHeader`.
 */
export function SortButton({ dir, className, ...rest }: SortButtonProps) {
  const button = useRef<HTMLButtonElement>(null)
  useSortSpoken(button, dir)
  return <button ref={button} type="button" className={cx('ui-sort-text', className)} {...rest} />
}
