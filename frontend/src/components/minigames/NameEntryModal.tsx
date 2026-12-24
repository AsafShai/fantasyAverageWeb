import { useState } from 'react'
import { Heading, TextInput, Button } from '../../ui'

const MAX = 24

export default function NameEntryModal({
  open,
  bestStreak,
  submitting,
  error,
  onSubmit,
  onDismiss,
}: {
  open: boolean
  bestStreak: number
  submitting?: boolean
  error?: string | null
  onSubmit: (name: string) => void
  onDismiss: () => void
}) {
  const [name, setName] = useState('')
  if (!open) return null

  const trimmed = name.trim()
  const valid = trimmed.length >= 1 && trimmed.length <= MAX

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim px-4">
      <div className="w-full max-w-md rounded-xl bg-surface border border-line p-6 shadow-xl">
        <Heading className="mb-1">
          You made the top 5!
        </Heading>
        <p className="text-sm text-ink-4 mb-4">
          Best streak: <span className="font-semibold text-accent">{bestStreak}</span>. Enter
          your name for the leaderboard:
        </p>
        <TextInput
          autoFocus
          maxLength={MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && valid && !submitting) onSubmit(trimmed)
          }}
          placeholder="Display name"
          className="px-3 py-2 text-base w-full mb-2"
        />
        <p className="text-xs text-faint mb-3">{trimmed.length}/{MAX}</p>
        {error && <p className="text-sm text-danger mb-2">{error}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="px-3 py-1.5 text-sm text-ink-4 hover:text-ink"
          >
            Skip
          </button>
          <Button
            variant="primary"
            size="md"
            disabled={!valid || submitting}
            onClick={() => onSubmit(trimmed)}
            className="py-1.5"
          >
            {submitting ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
    </div>
  )
}
