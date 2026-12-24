import { useCallback, useMemo } from 'react'
import MinigameAnswerReveal from '../../components/minigames/MinigameAnswerReveal'
import MinigamePage from '../../components/minigames/MinigamePage'
import MinigameRunOverSummary from '../../components/minigames/MinigameRunOverSummary'
import RoundSuccessIndicator from '../../components/minigames/RoundSuccessIndicator'
import TeamPicker from '../../components/minigames/TeamPicker'
import TimerBar from '../../components/minigames/TimerBar'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import { getErrorMessage } from '../../utils/errorMessage'
import { useMinigamePlayers } from '../../minigames/useMinigamePlayers'
import { buildNbaTeamOptions, pickRandomPlayer } from '../../minigames/players'
import { WHO_HE_ROUND_SECONDS } from '../../minigames/types'
import { useTimedStreak } from '../../minigames/useTimedStreak'
import { useMobileRedesign } from '../../mobile/flag'
import { Button } from '../../ui'

export default function WhoHePlayForGame() {
  const { players, isLoading, error } = useMinigamePlayers()
  const mobile = useMobileRedesign()
  const teams = useMemo(() => buildNbaTeamOptions(players), [players])
  const pick = useCallback(
    (excludeId?: string) => (players.length ? pickRandomPlayer(players, excludeId) : null),
    [players],
  )
  const game = useTimedStreak('who-he-play-for', pick)

  if (isLoading) return <LoadingSpinner />
  if (error || !players.length) return <ErrorMessage message={getErrorMessage(error, 'Failed to load players')} />

  return (
    <MinigamePage
      slug="who-he-play-for"
      title="Who He Play For?"
      subtitle={`Pick the team — ${WHO_HE_ROUND_SECONDS}s per round`}
      stats={game.stats}
      lobby={game.lobby}
      runOver={
        <>
          <MinigameRunOverSummary bestStreak={game.runEnd.finalScore} />
          {game.reveal ? <MinigameAnswerReveal player={game.reveal} detail={`Team: ${game.reveal.team}`} /> : null}
        </>
      }
      onStart={game.startNewGame}
      boardClassName="space-y-4 p-6"
      board={game.player && (
        <>
          <TimerBar
            totalSeconds={WHO_HE_ROUND_SECONDS}
            running={!game.roundOk}
            resetKey={game.timerKey}
            onTimeout={game.endRun}
            prominent={mobile}
          />
          {game.roundOk && <RoundSuccessIndicator />}
          <p className="text-3xl font-bold text-center text-ink py-6">{game.player.displayName}</p>
          <Button variant="link" onClick={game.endRun} disabled={game.roundOk} className="text-danger relative z-30 block mx-auto text-sm">
            Give up
          </Button>
          <TeamPicker teams={teams} disabled={game.roundOk} onPick={team => game.answer(player => team.abbr === player.teamAbbr)} />
        </>
      )}
      leaderboardDescription="Top 5 best streaks (newer wins ties)"
      runEnd={game.runEnd}
    />
  )
}
