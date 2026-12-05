import type { RankingColumnGroup } from './rankingColumns'

interface HideColumnsProps {
  groups: RankingColumnGroup[]
  hidden: ReadonlySet<string>
  onToggle: (id: string) => void
  onShowAll: () => void
}

/** Columns that can be taken off the rankings table. Filled chips are shown. */
export function HideColumns({ groups, hidden, onToggle, onShowAll }: HideColumnsProps) {
  const hiddenCount = groups.reduce(
    (count, group) => count + group.columns.filter(column => hidden.has(column.id)).length,
    0,
  )
  return (
    <details className="pr-columns">
      <summary>
        <span className="pr-columns-title">Columns</span>
        <span className="pr-columns-note">
          {hiddenCount === 0 ? 'All shown' : `${hiddenCount} hidden`} · # and player stay
        </span>
      </summary>
      <div className="pr-columns-body">
        <p className="pr-columns-hint">Filled stays in the table. Tap a column to hide it.</p>
        {groups.map(group => (
          <div key={group.title} className="pr-col-group">
            <span className="pr-label">{group.title}</span>
            <div className="pr-col-chips" role="group" aria-label={group.title}>
              {group.columns.map(column => {
                const shown = !hidden.has(column.id)
                return (
                  <button
                    key={column.id}
                    type="button"
                    className="pr-col-chip"
                    aria-pressed={shown}
                    onClick={() => onToggle(column.id)}
                  >
                    {column.label}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        {hiddenCount > 0 && (
          <button type="button" className="pr-col-showall" onClick={onShowAll}>
            Show all columns
          </button>
        )}
      </div>
    </details>
  )
}
