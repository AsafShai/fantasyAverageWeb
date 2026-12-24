import { useCallback, useMemo } from 'react'
import MinigameAnswerReveal from '../../components/minigames/MinigameAnswerReveal'
import MinigamePage from '../../components/minigames/MinigamePage'
import MinigameRunOverSummary from '../../components/minigames/MinigameRunOverSummary'
import PlayerPicker from '../../components/minigames/PlayerPicker'
import RoundSuccessIndicator from '../../components/minigames/RoundSuccessIndicator'
import TimerBar from '../../components/minigames/TimerBar'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import { getErrorMessage } from '../../utils/errorMessage'
import { useMinigamePlayers } from '../../minigames/useMinigamePlayers'
import { pickRandomPlayerWithPhoto, playersWithPhotos } from '../../minigames/players'
import { useTimedStreak } from '../../minigames/useTimedStreak'
import { NOW_YOU_SEE_ME_ROUND_SECONDS } from '../../minigames/types'
import { useMobileRedesign } from '../../mobile/flag'
import { Button } from '../../ui'

export default function NowYouSeeMeGame() {
  const { players, isLoading, error } = useMinigamePlayers()
  const mobile = useMobileRedesign()
  const photoPlayers = useMemo(() => playersWithPhotos(players), [players])
  const pick = useCallback(
    (excludeId?: string) => (photoPlayers.length ? pickRandomPlayerWithPhoto(photoPlayers, excludeId) : null),
    [photoPlayers],
  )
  const game = useTimedStreak('now-you-see-me', pick)

  if (isLoading) return <LoadingSpinner />
  if (error || !players.length) return <ErrorMessage message={getErrorMessage(error, 'Failed to load players')} />
  if (!photoPlayers.length) return <ErrorMessage message="No players with photos available" />

  return (
    <MinigamePage
      slug="now-you-see-me"
      title="Now You See Me"
      subtitle={`Name the player from their photo — ${NOW_YOU_SEE_ME_ROUND_SECONDS}s`}
      stats={game.stats}
      lobby={game.lobby}
      runOver={
        <>
          <MinigameRunOverSummary bestStreak={game.runEnd.finalScore} />
          {game.reveal ? <MinigameAnswerReveal player={game.reveal} /> : null}
        </>
      }
      onStart={game.startNewGame}
      boardClassName="space-y-4 p-6"
      board={game.player && (
        <>
          <div className={mobile ? 'mg-timer-sticky -mx-1 px-1 pb-2 bg-surface' : ''}>
            <TimerBar
              totalSeconds={NOW_YOU_SEE_ME_ROUND_SECONDS}
              running={!game.roundOk}
              resetKey={game.timerKey}
              onTimeout={game.endRun}
              prominent
            />
          </div>
          {game.roundOk && <RoundSuccessIndicator />}
          <div className="flex justify-center py-4">
            <img
              src={game.player.photoUrl!}
              alt="Mystery player"
              className="w-40 h-40 sm:w-52 sm:h-52 rounded-full object-cover object-top border-4 border-line"
            />
          </div>
          <Button variant="link" onClick={game.endRun} disabled={game.roundOk} className="text-danger block mx-auto text-sm">
            Give up
          </Button>
          <div className="flex justify-center w-full">
            <PlayerPicker
              players={players}
              hideHeadshot
              disabled={game.roundOk}
              onGuess={guess => game.answer(player => guess.id === player.id)}
            />
          </div>
        </>
      )}
      leaderboardDescription="Top 5 best streaks (newer wins ties)"
      runEnd={game.runEnd}
    />
  )
}
