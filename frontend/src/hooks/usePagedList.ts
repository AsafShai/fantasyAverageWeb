import { useMemo, useState } from 'react'

/** One page of a list held in the browser. A change of `listingKey` (filters, page size) goes back to page 1. */
export function usePagedList<T>(items: T[], pageSize: number, listingKey: string) {
  const [page, setPage] = useState(1)
  const [pagedKey, setPagedKey] = useState(listingKey)
  if (listingKey !== pagedKey) {
    setPagedKey(listingKey)
    setPage(1)
  }
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  // The list can shrink under the reader.
  const safePage = Math.min(page, totalPages)
  const start = (safePage - 1) * pageSize
  const slice = useMemo(() => items.slice(start, start + pageSize), [items, start, pageSize])
  return {
    setPage,
    safePage,
    totalPages,
    slice,
    from: items.length === 0 ? 0 : start + 1,
    to: Math.min(safePage * pageSize, items.length),
  }
}
