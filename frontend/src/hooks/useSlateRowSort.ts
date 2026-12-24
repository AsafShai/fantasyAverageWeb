import { useMemo, useState } from 'react'
import type { SlateTeamRow } from '../utils/slateWindow'

export type SlateSortKey = 'abbreviation' | 'games' | 'delta' | 'b2b' | 'nextIndex'

const COMPARE: Record<SlateSortKey, (a: SlateTeamRow, b: SlateTeamRow) => number> = {
  abbreviation: (a, b) => a.abbreviation.localeCompare(b.abbreviation),
  games: (a, b) => a.games - b.games,
  delta: (a, b) => a.delta - b.delta,
  b2b: (a, b) => a.b2b - b.b2b,
  nextIndex: (a, b) => b.nextIndex - a.nextIndex,
}

/** Sorting of the schedule's team grid: most games over the average first. */
export function useSlateRowSort(rows: SlateTeamRow[]) {
  const [sortKey, setSortKey] = useState<SlateSortKey>('delta')
  const [sortDir, setSortDir] = useState<1 | -1>(-1)
  const sorted = useMemo(
    () => [...rows].sort((a, b) => COMPARE[sortKey](a, b) * sortDir || a.abbreviation.localeCompare(b.abbreviation)),
    [rows, sortDir, sortKey],
  )
  const toggleSort = (key: SlateSortKey) => {
    if (key === sortKey) return setSortDir(current => (current === 1 ? -1 : 1))
    setSortKey(key)
    setSortDir(key === 'abbreviation' || key === 'nextIndex' ? 1 : -1)
  }
  return { sorted, sortKey, sortDir, toggleSort }
}
