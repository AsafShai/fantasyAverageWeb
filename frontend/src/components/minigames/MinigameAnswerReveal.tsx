import type { MinigamePlayer } from '../../minigames/types'

/** Photo + name shown after a run ends (give up, timeout, max wrong guesses). */
export default function MinigameAnswerReveal({
  player,
  label = 'Answer',
  detail,
}: {
  player: MinigamePlayer
  label?: string
  detail?: string
}) {
  return (
    <div className="mb-4 flex flex-col items-center gap-2 text-center">
      {player.photoUrl ? (
        <img
          src={player.photoUrl}
          alt=""
          className="w-24 h-24 rounded-full object-cover object-top border-2 border-line"
        />
      ) : null}
      <p className="text-sm text-ink-4">
        {label}: <strong className="text-ink">{player.displayName}</strong>
      </p>
      {detail ? <p className="text-xs text-muted">{detail}</p> : null}
    </div>
  )
}
