import { useMemo, useState } from 'react'
import { useGetAdpQuery } from '../../store/api/fantasyApi'
import type { AdpPlayer } from '../../types/api'

/**
 * Full ADP rows (photo, stats, sites) for the ids on screen: asks only for the ones
 * not loaded yet and keeps every batch. `batch` is the latest answer.
 */
export function useAdpDetails(neededIds: string[], options: { ranked_only?: boolean } = {}) {
  const [detailsById, setDetailsById] = useState<ReadonlyMap<string, AdpPlayer>>(() => new Map())
  const missing = useMemo(() => neededIds.filter((id) => !detailsById.has(id)), [neededIds, detailsById])
  const { data: batch } = useGetAdpQuery(
    { ids: missing.join(','), include_stats: true, ...options },
    { skip: missing.length === 0 },
  )
  // Fold each new batch into the accumulated map as it arrives.
  const [merged, setMerged] = useState<typeof batch>(undefined)
  if (batch !== merged) {
    setMerged(batch)
    if (batch?.players.length) setDetailsById((prev) => mergeById(prev, batch.players))
  }
  return { detailsById, batch }
}

/** The same map when nothing changed, so memos on it hold. */
export function mergeById<T extends { id: string }>(prev: ReadonlyMap<string, T>, rows: T[]): ReadonlyMap<string, T> {
  if (rows.every((row) => prev.get(row.id) === row)) return prev
  const next = new Map(prev)
  for (const row of rows) next.set(row.id, row)
  return next
}
