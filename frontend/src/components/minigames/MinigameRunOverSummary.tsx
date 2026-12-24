/** Score line(s) in the lobby after a run ends. */
export default function MinigameRunOverSummary({
  bestStreak,
  hintsUsed,
}: {
  bestStreak: number | null | undefined
  hintsUsed?: number | null
}) {
  if (bestStreak == null) return null
  return (
    <div className="mb-3 space-y-1 text-center">
      <p className="text-lg text-ink-2">
        Run over — best streak: <strong>{bestStreak}</strong>
      </p>
      {hintsUsed != null && (
        <p className="text-sm text-muted">Hints used this run: {hintsUsed}</p>
      )}
    </div>
  )
}
