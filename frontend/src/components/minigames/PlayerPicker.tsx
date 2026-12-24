import { useMemo, useRef, useState } from 'react'
import type { MinigamePlayer } from '../../minigames/types'
import PickList from './PickList'
import { arrowKeys, TextInput, Button, Popover, useClickAway } from '../../ui'

const LIST_KEYS = arrowKeys({ items: '[role="option"]' })

export default function PlayerPicker({
  players,
  excludeIds = [],
  hideHeadshot = false,
  disabled = false,
  confirmBeforeSubmit = false,
  onGuess,
}: {
  players: MinigamePlayer[]
  excludeIds?: string[]
  hideHeadshot?: boolean
  disabled?: boolean
  /** Ask once before committing (Now You See Me — avoids mis-taps). */
  confirmBeforeSubmit?: boolean
  onGuess: (player: MinigamePlayer) => void
}) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<MinigamePlayer | null>(null)
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState<MinigamePlayer | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  const excluded = useMemo(() => new Set(excludeIds), [excludeIds])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const sorted = [...players]
      .filter((p) => !excluded.has(p.id))
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'en'))
    if (!q) return sorted.slice(0, 100)
    return sorted
      .filter(
        (p) =>
          p.displayName.toLowerCase().includes(q) ||
          p.team.toLowerCase().includes(q) ||
          p.teamAbbr.toLowerCase().includes(q),
      )
      .slice(0, 100)
  }, [players, query, excluded])

  useClickAway(rootRef, () => setOpen(false), { open })

  const commitGuess = (player: MinigamePlayer) => {
    onGuess(player)
    setSelected(null)
    setQuery('')
    setOpen(false)
    setConfirming(null)
  }

  const trySubmitFromInput = () => {
    if (disabled) return
    if (selected) {
      if (confirmBeforeSubmit) setConfirming(selected)
      else commitGuess(selected)
      return
    }
    const q = query.trim().toLowerCase()
    if (!q) return
    const exact = results.find((p) => p.displayName.toLowerCase() === q)
    const pick = exact ?? (results.length === 1 ? results[0] : null)
    if (pick) {
      if (confirmBeforeSubmit) setConfirming(pick)
      else commitGuess(pick)
    }
  }

  return (
    <div ref={rootRef} onKeyDown={LIST_KEYS} className={`relative w-full max-w-md ${open ? 'z-30' : 'z-0'}`}>
      <div className="flex min-w-0 items-center gap-2">
        <TextInput
          disabled={disabled}
          value={selected ? selected.displayName : query}
          onChange={(e) => {
            setSelected(null)
            setConfirming(null)
            setQuery(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              trySubmitFromInput()
            }
          }}
          aria-label="Search player"
        placeholder="Search player…"
          className="px-3 py-2 min-w-0 flex-1"
        />
        {selected && !hideHeadshot && selected.photoUrl ? (
          <img
            src={selected.photoUrl}
            alt=""
            className="h-10 w-10 shrink-0 rounded-full object-cover object-top"
          />
        ) : null}
        <Button
          variant="primary"
          size="md"
          disabled={disabled || (!selected && !query.trim())}
          onClick={trySubmitFromInput}
          className="shrink-0"
        >
          Guess
        </Button>
      </div>
      {open && !disabled && (
        <PickList label="Players" items={results} row={p => ({ key: p.id, name: p.displayName, note: p.teamAbbr })} onPick={p => {
          setSelected(p)
          setQuery(p.displayName)
          setOpen(false)
        }} />
      )}
      {confirming && (
        <Popover
          className="mt-3 rounded-lg border-line-blue bg-selected text-sm shadow-none"
          aria-label="Confirm guess"
        >
          <p className="mb-2 text-ink-2">
            Lock in <strong>{confirming.displayName}</strong>? A wrong name ends your streak.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => commitGuess(confirming)} className="font-medium">
              Yes, submit
            </Button>
            <Button
              onClick={() => setConfirming(null)}
            >
              Cancel
            </Button>
          </div>
        </Popover>
      )}
    </div>
  )
}
