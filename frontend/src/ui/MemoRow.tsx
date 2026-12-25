import { memo, type ReactNode } from 'react'

/**
 * A row of a long table, drawn again only when one of `deps` changes, so that moving the drawn
 * range costs the new rows alone. `deps` has to name everything `draw` reads.
 */
export const MemoRow = memo(
  function MemoRow({ draw }: { draw: () => ReactNode; deps: readonly unknown[] }) {
    return draw()
  },
  (a, b) => a.deps.length === b.deps.length && a.deps.every((d, i) => Object.is(d, b.deps[i])),
)
