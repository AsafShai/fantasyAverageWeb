/** Game days the Projections slate calendar may offer. Empty live date is left out. */
export function allowedSlateDates(
  current: string | null | undefined,
  upcoming: readonly string[],
  past: readonly string[] = [],
): string[] {
  const dates = new Set<string>()
  if (current) dates.add(current)
  for (const date of upcoming) dates.add(date)
  for (const date of past) dates.add(date)
  return [...dates].sort()
}

/** Live view stays on `''`; any other game day is stored as that ISO date. */
export function slateDateFromPick(iso: string, current: string | null | undefined): string {
  return current && iso === current ? '' : iso
}

export function selectedSlateIso(slateDate: string, current: string | null | undefined): string {
  return slateDate || current || ''
}

export function parseIso(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

export function toIso(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function monthCells(year: number, month: number): string[] {
  const first = new Date(Date.UTC(year, month, 1))
  const lead = first.getUTCDay()
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const cells: string[] = []
  for (let index = 0; index < lead; index += 1) {
    cells.push(toIso(new Date(Date.UTC(year, month, 1 - (lead - index)))))
  }
  for (let day = 1; day <= count; day += 1) {
    cells.push(toIso(new Date(Date.UTC(year, month, day))))
  }
  while (cells.length % 7 !== 0) {
    const next = parseIso(cells[cells.length - 1])
    next.setUTCDate(next.getUTCDate() + 1)
    cells.push(toIso(next))
  }
  return cells
}

export function monthHasAllowed(year: number, month: number, allowed: ReadonlySet<string>): boolean {
  const first = toIso(new Date(Date.UTC(year, month, 1)))
  const last = toIso(new Date(Date.UTC(year, month + 1, 0)))
  for (const date of allowed) {
    if (date >= first && date <= last) return true
  }
  return false
}

export function dayName(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parseIso(iso))
}

export function monthName(year: number, month: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month, 1)))
}

export function formatSlateDay(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(parseIso(iso))
}

export function slateButtonLabel(slateDate: string, current: string | null | undefined): string {
  const iso = selectedSlateIso(slateDate, current)
  if (!iso) return current === undefined ? 'Loading…' : 'No games scheduled'
  const day = formatSlateDay(iso)
  return slateDate ? day : `Live · ${day}`
}

export function adjacentSlateDate(allowed: readonly string[], selected: string, step: -1 | 1): string | undefined {
  const index = allowed.indexOf(selected)
  if (index < 0) return undefined
  return allowed[index + step]
}

export const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
