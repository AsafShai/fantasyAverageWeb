import { useEffect, useMemo, useRef, useState } from 'react'
import PlayerIdentityCell from './PlayerIdentityCell'
import { previewMove } from '../../utils/draftRankings'
import type { AdpPlayer } from '../../types/api'
import { Heading, Button, Dialog } from '../../ui'

export default function MoveToModal({
  player,
  currentRank,
  order,
  playersById,
  onConfirm,
  onClose,
  onNeedIds,
}: {
  player: AdpPlayer
  currentRank: number
  order: string[]
  playersById: Map<string, AdpPlayer>
  onConfirm: (rank: number) => void
  onClose: () => void
  onNeedIds: (ids: string[]) => void
}) {
  const [rankText, setRankText] = useState(String(currentRank))
  const inputRef = useRef<HTMLInputElement>(null)
  const maxRank = Math.max(1, order.length)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  const parsed = Number(rankText)
  const rank = Number.isFinite(parsed) ? Math.max(1, Math.min(Math.round(parsed), maxRank)) : null
  const stepRank = (delta: number) => {
    const next = Math.max(1, Math.min((rank ?? currentRank) + delta, maxRank))
    setRankText(String(next))
  }
  const preview = useMemo(
    () => (rank == null ? null : previewMove(order, player.id, rank)),
    [order, player.id, rank],
  )

  useEffect(() => {
    onNeedIds(preview ? [...preview.above, player.id, ...preview.below] : [player.id])
  }, [preview, player.id, onNeedIds])

  const rows = preview
    ? [
        ...preview.above.map((id, i) => ({
          id,
          rank: preview.index - preview.above.length + i + 1,
          highlight: false,
        })),
        { id: player.id, rank: preview.index + 1, highlight: true },
        ...preview.below.map((id, i) => ({
          id,
          rank: preview.index + 2 + i,
          highlight: false,
        })),
      ]
    : []

  return (
    <Dialog onClose={onClose} labelledBy="move-to-title" size="lg" layerClassName="z-[60]">
      <Heading size="card" id="move-to-title">
        Move {player.name}
      </Heading>
      <p className="text-sm text-muted mt-1">
        Currently #{currentRank}. Enter a new rank — the rest of the board shifts around that slot.
      </p>
      <label className="mt-4 flex items-center gap-2 text-sm">
        <span className="text-ink-4 whitespace-nowrap">Move to rank</span>
        <div className="inline-flex items-center rounded-md border border-line-strong overflow-hidden bg-surface">
          <button
            type="button"
            disabled={rank != null ? rank <= 1 : currentRank <= 1}
            onClick={() => stepRank(-1)}
            className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 text-lg leading-none text-ink-3 hover:bg-sunken disabled:opacity-40 disabled:hover:bg-transparent"
            aria-label="Decrease rank"
          >
            −
          </button>
          <input
            ref={inputRef}
            type="number"
            inputMode="numeric"
            min={1}
            max={maxRank}
            value={rankText}
            onChange={(e) => setRankText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && rank != null) onConfirm(rank)
            }}
            aria-label={`Move to rank of ${maxRank}`}
            className="w-16 sm:w-20 border-x border-line-strong bg-transparent px-2 py-2 sm:py-1.5 text-center text-base sm:text-sm tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <button
            type="button"
            disabled={rank != null ? rank >= maxRank : currentRank >= maxRank}
            onClick={() => stepRank(1)}
            className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 text-lg leading-none text-ink-3 hover:bg-sunken disabled:opacity-40 disabled:hover:bg-transparent"
            aria-label="Increase rank"
          >
            +
          </button>
        </div>
        <span className="text-xs text-faint">of {maxRank}</span>
      </label>

      <div className="mt-4 rounded-lg border border-line overflow-hidden">
        <div className="px-3 py-1.5 text-2xs font-semibold uppercase tracking-wide text-muted bg-sunken border-b border-line">
          Nearby after move
        </div>
        {rank == null ? (
          <p className="px-3 py-6 text-sm text-center text-faint">Enter a rank to preview.</p>
        ) : (
          <ul>
            {rows.map((row) => {
              const p = playersById.get(row.id)
              if (!p) return null
              return (
                <li
                  key={`${row.id}-${row.rank}`}
                  className={`flex items-center gap-3 px-3 py-2 border-b last:border-b-0 border-line-soft ${
                    row.highlight
                      ? 'bg-tint-blue ring-1 ring-inset ring-line-blue-strong'
                      : 'bg-surface'
                  }`}
                >
                  <span className="w-8 text-right tabular-nums text-sm font-semibold text-muted">
                    {row.rank}
                  </span>
                  <div className="min-w-0 flex-1">
                    <PlayerIdentityCell
                      name={p.name}
                      playerId={p.espn_id}
                      photoUrl={p.photo_url}
                      teamAbbr={p.team_abbr}
                      positions={p.positions}
                    />
                  </div>
                  {row.highlight ? (
                    <span className="text-2xs font-semibold uppercase tracking-wide text-link-strong shrink-0">
                      Here
                    </span>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose} className="py-2.5 flex-1 sm:flex-none sm:py-1.5">
          Cancel
        </Button>
        <Button variant="primary"
          disabled={rank == null}
          onClick={() => rank != null && onConfirm(rank)}
          size="md" className="flex-1 sm:flex-none py-2.5 sm:py-1.5"
        >
          Confirm move
        </Button>
      </div>
    </Dialog>
  )
}
