import type { RankingColumnGroup } from './rankingColumns'

interface HideColumnsProps {
  groups: RankingColumnGroup[]
  hidden: ReadonlySet<string>
  onToggle: (id: string) => void
  /** Hides (true) or shows (false) every listed column at once. */
  onSetHidden: (ids: string[], hide: boolean) => void
  onShowAll: () => void
}

/** Columns that can be taken off the rankings table. Filled chips are shown. */
export function HideColumns({ groups, hidden, onToggle, onSetHidden, onShowAll }: HideColumnsProps) {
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
        <p className="pr-columns-hint">Filled stays in the table. Tap a column to hide it, or hide a whole group.</p>
        {groups.map(group => {
          const ids = group.columns.map(column => column.id)
          const anyShown = ids.some(id => !hidden.has(id))
          return (
            <div key={group.title} className="pr-col-group">
              <div className="pr-col-group-head">
                <span className="pr-label">{group.title}</span>
                {ids.length > 1 && (
                  <button
                    type="button"
                    className="pr-col-groupbtn"
                    aria-label={`${anyShown ? 'Hide' : 'Show'} all ${group.title} columns`}
                    onClick={() => onSetHidden(ids, anyShown)}
                  >
                    {anyShown ? 'Hide all' : 'Show all'}
                  </button>
                )}
              </div>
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
          )
        })}
        {hiddenCount > 0 && (
          <button type="button" className="pr-col-showall" onClick={onShowAll}>
            Show all columns
          </button>
        )}
      </div>
    </details>
  )
}
