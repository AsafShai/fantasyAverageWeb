import { useState } from 'react'

export interface TrendSort {
  col: string
  asc: boolean
  toggle: (col: string) => void
}

/** Sorted column of a Trends table: a new column starts high to low, the same one flips. */
export function useTrendSort(initial: string): TrendSort {
  const [col, setCol] = useState(initial)
  const [asc, setAsc] = useState(false)
  const toggle = (next: string) => {
    if (next === col) setAsc(a => !a)
    else { setCol(next); setAsc(false) }
  }
  return { col, asc, toggle }
}
