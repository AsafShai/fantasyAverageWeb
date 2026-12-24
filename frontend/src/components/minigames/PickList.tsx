import { cx } from '../../ui'

/** Suggestions under a game's search box: a name and a short team code per row. */
export default function PickList<T>({ items, row, onPick, className }: {
  items: T[]
  row: (item: T) => { key: string; name: string; note: string }
  onPick: (item: T) => void
  className?: string
}) {
  return (
    <ul className={cx('absolute z-50 mt-1 max-h-56 w-full overflow-auto rounded-md border border-line bg-surface text-sm shadow-xl isolate', className)}>
      {items.map(item => {
        const { key, name, note } = row(item)
        return (
          <li key={key}>
            <button type="button" className="w-full text-left px-3 py-2 hover:bg-row-blue flex justify-between gap-2" onClick={() => onPick(item)}>
              <span className="font-medium text-ink">{name}</span>
              <span className="text-faint">{note}</span>
            </button>
          </li>
        )
      })}
      {items.length === 0 && <li className="px-3 py-2 text-faint">No matches</li>}
    </ul>
  )
}
