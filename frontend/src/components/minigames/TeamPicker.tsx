import { useMemo, useRef, useState } from 'react'
import type { NbaTeamOption } from '../../minigames/types'
import PickList from './PickList'
import { arrowKeys, TextInput, useClickAway } from '../../ui'

const LIST_KEYS = arrowKeys({ items: '[role="option"]' })

export default function TeamPicker({
  teams,
  disabled = false,
  onPick,
}: {
  teams: NbaTeamOption[]
  disabled?: boolean
  onPick: (team: NbaTeamOption) => void
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return teams
    return teams.filter(
      (t) => t.label.toLowerCase().includes(q) || t.abbr.toLowerCase().includes(q),
    )
  }, [teams, query])

  useClickAway(rootRef, () => setOpen(false), { open })

  return (
    <div ref={rootRef} onKeyDown={LIST_KEYS} className="relative w-full max-w-md">
      <TextInput
        disabled={disabled}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        aria-label="Filter by city or abbreviation"
        placeholder="Filter by city or abbreviation…"
        className="px-3 py-2 w-full"
      />
      {open && !disabled && (
        <PickList label="Teams" items={results} row={t => ({ key: t.abbr, name: t.label, note: t.abbr })} onPick={t => {
          onPick(t)
          setQuery('')
          setOpen(false)
        }} />
      )}
    </div>
  )
}
