import { useState } from 'react'
import { validateDateRange } from '../utils/dateRange'

interface AppliedDates {
  startDate?: string
  endDate?: string
}

/**
 * The From / To fields of a page and the range that is applied. Typing checks
 * the dates; nothing loads until they are applied.
 */
export function useDateRangeFilter({ seasonStart, today, initial = {} }: {
  seasonStart: string | null | undefined
  today: string
  initial?: AppliedDates
}) {
  const [startDate, setStart] = useState(initial.startDate ?? '')
  const [endDate, setEnd] = useState(initial.endDate ?? '')
  const [dateError, setDateError] = useState('')
  const [appliedDates, setAppliedDates] = useState<AppliedDates>(initial)

  const check = (start: string, end: string) => {
    const problem = validateDateRange(start, end, seasonStart, today) ?? ''
    setDateError(problem)
    return problem === ''
  }
  const fill = (start: string, end: string) => {
    setStart(start)
    setEnd(end)
  }

  return {
    startDate,
    endDate,
    dateError,
    appliedDates,
    isDateRangeActive: Boolean(appliedDates.startDate && appliedDates.endDate),
    setStartDate: (value: string) => {
      setStart(value)
      check(value, endDate)
    },
    setEndDate: (value: string) => {
      setEnd(value)
      check(startDate, value)
    },
    /** Fills both fields without applying them. */
    fillDates: (start: string, end: string) => {
      fill(start, end)
      check(start, end)
    },
    applyDates: () => {
      if (startDate && endDate && !dateError) setAppliedDates({ startDate, endDate })
    },
    clearDates: () => {
      fill('', '')
      setDateError('')
      setAppliedDates({})
    },
    /** Fills the fields and applies them at once; `trusted` skips the check. */
    applyRange: (start: string, end: string, trusted = false) => {
      if (trusted) setDateError('')
      else if (!check(start, end)) return
      fill(start, end)
      setAppliedDates({ startDate: start, endDate: end })
    },
  }
}
