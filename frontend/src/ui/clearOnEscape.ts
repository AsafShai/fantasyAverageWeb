import type { KeyboardEvent } from 'react'

/** Escape empties a search field. Pressed again, on an empty one, it closes the window or list around it. */
export function clearOnEscape(event: KeyboardEvent, value: string, onChange: (value: string) => void) {
  if (event.key !== 'Escape' || value === '') return
  event.stopPropagation()
  event.preventDefault()
  onChange('')
}
