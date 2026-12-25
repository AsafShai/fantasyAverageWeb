import { useCallback, useMemo, useState } from 'react'
import MinigameAnswerReveal from '../../components/minigames/MinigameAnswerReveal'
import MinigamePage from '../../components/minigames/MinigamePage'
import NextPlayer from '../../components/minigames/NextPlayer'
import MinigameRunOverSummary from '../../components/minigames/MinigameRunOverSummary'
import AutoNextToggle from '../../components/minigames/AutoNextToggle'
import HangmanMobileToolbar from '../../components/minigames/HangmanMobileToolbar'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import { getErrorMessage } from '../../utils/errorMessage'
import { useMinigamePlayers } from '../../minigames/useMinigamePlayers'
import { pickRandomPlayer } from '../../minigames/players'
import { createStreakState, incrementHints, onRoundLoss, onRoundWin } from '../../minigames/streak'
import { useAutoNext } from '../../minigames/useAutoNext'
import { useRunEnd } from '../../minigames/useRunEnd'
import { HANGMAN_MAX_WRONG, type MinigamePlayer } from '../../minigames/types'
import { useMobileRedesign } from '../../mobile/flag'
import { Button, announce } from '../../ui'

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const HINTS = [
  { bit: 0, label: 'Conference' },
  { bit: 1, label: 'Team' },
  { bit: 2, label: 'Position' },
  { bit: 3, label: 'Photo' },
] as const

function lettersInName(name: string): Set<string> {
  const set = new Set<string>()
  for (const ch of name.toUpperCase()) {
    if (ch >= 'A' && ch <= 'Z') set.add(ch)
  }
  return set
}

function HangmanFigure({ wrong }: { wrong: number }) {
  return (
    <svg role="img" aria-label={`Hangman, ${wrong} of ${HANGMAN_MAX_WRONG} misses`} viewBox="0 0 100 120" className="w-28 h-36 mx-auto text-ink-2">
      <line x1="10" y1="110" x2="90" y2="110" stroke="currentColor" strokeWidth="3" />
      <line x1="30" y1="110" x2="30" y2="10" stroke="currentColor" strokeWidth="3" />
      <line x1="30" y1="10" x2="70" y2="10" stroke="currentColor" strokeWidth="3" />
      <line x1="70" y1="10" x2="70" y2="25" stroke="currentColor" strokeWidth="3" />
      {wrong >= 1 && <circle cx="70" cy="35" r="10" fill="none" stroke="currentColor" strokeWidth="2" />}
      {wrong >= 2 && <line x1="70" y1="45" x2="70" y2="75" stroke="currentColor" strokeWidth="2" />}
      {wrong >= 3 && <line x1="70" y1="55" x2="55" y2="65" stroke="currentColor" strokeWidth="2" />}
      {wrong >= 4 && <line x1="70" y1="55" x2="85" y2="65" stroke="currentColor" strokeWidth="2" />}
      {wrong >= 5 && <line x1="70" y1="75" x2="55" y2="95" stroke="currentColor" strokeWidth="2" />}
      {wrong >= 6 && <line x1="70" y1="75" x2="85" y2="95" stroke="currentColor" strokeWidth="2" />}
      {wrong >= 7 && (
        <>
          <line x1="66" y1="32" x2="70" y2="36" stroke="currentColor" strokeWidth="2" />
          <line x1="70" y1="32" x2="66" y2="36" stroke="currentColor" strokeWidth="2" />
          <line x1="70" y1="32" x2="74" y2="36" stroke="currentColor" strokeWidth="2" />
          <line x1="74" y1="32" x2="70" y2="36" stroke="currentColor" strokeWidth="2" />
        </>
      )}
    </svg>
  )
}

export default function HangmanGame() {
  const { players, isLoading, error } = useMinigamePlayers()
  const runEnd = useRunEnd('hangman')
  const mobile = useMobileRedesign()

  const [phase, setPhase] = useState<'lobby' | 'playing' | 'won'>('lobby')
  const [player, setPlayer] = useState<MinigamePlayer | null>(null)
  const [guessed, setGuessed] = useState<Set<string>>(new Set())
  const [wrong, setWrong] = useState(0)
  const [hintMask, setHintMask] = useState(0)
  const [streak, setStreak] = useState(createStreakState())
  const [runReveal, setRunReveal] = useState<MinigamePlayer | null>(null)
  const [lastRunHints, setLastRunHints] = useState<number | null>(null)

  const needed = useMemo(() => (player ? lettersInName(player.displayName) : new Set<string>()), [player])

  const startRound = useCallback(
    (excludeId?: string) => {
      if (!players.length) return
      const next = pickRandomPlayer(players, excludeId)
      setPlayer(next)
      setGuessed(new Set())
      setWrong(0)
      setHintMask(0)
      setPhase('playing')
    },
    [players],
  )

  const startNewGame = () => {
    runEnd.clearFinal()
    setRunReveal(null)
    setLastRunHints(null)
    setStreak(createStreakState())
    startRound()
  }

  const endRun = useCallback(
    (s = streak) => {
      if (player) setRunReveal(player)
      setLastRunHints(s.minHintsForBestTie ?? s.runHintsUsed)
      setPhase('lobby')
      setPlayer(null)
      void runEnd.handleRunEnd({
        bestStreak: s.bestStreak,
        hintsUsed: s.minHintsForBestTie ?? s.runHintsUsed,
      })
      setStreak(onRoundLoss(s))
    },
    [player, runEnd, streak],
  )

  const goNext = useCallback(() => {
    startRound(player?.id)
  }, [player?.id, startRound])

  const { autoNext, setAutoNext, countdown } = useAutoNext(phase === 'won', goNext)

  const onLetter = (letter: string) => {
    if (phase !== 'playing' || !player || guessed.has(letter)) return
    const nextGuessed = new Set(guessed)
    nextGuessed.add(letter)
    setGuessed(nextGuessed)
    const left = [...needed].filter((l) => !nextGuessed.has(l)).length
    announce(needed.has(letter)
      ? `${letter} is in the name. ${left} ${left === 1 ? 'letter' : 'letters'} to find`
      : `${letter} is not in the name. ${wrong + 1} of ${HANGMAN_MAX_WRONG} misses`)

    if (!needed.has(letter)) {
      const w = wrong + 1
      setWrong(w)
      if (w >= HANGMAN_MAX_WRONG) endRun()
      return
    }

    const allFound = [...needed].every((l) => nextGuessed.has(l))
    if (allFound) {
      const nextStreak = onRoundWin(streak)
      setStreak(nextStreak)
      setPhase('won')
    }
  }

  const revealHint = (bit: number) => {
    if (phase !== 'playing' || (hintMask & (1 << bit)) !== 0) return
    setHintMask((m) => m | (1 << bit))
    setStreak((s) => incrementHints(s))
  }

  if (isLoading) return <LoadingSpinner />
  if (error || !players.length) return <ErrorMessage message={getErrorMessage(error, 'Failed to load players')} />

  const board = player && (
    <>
      {(phase === 'playing' || phase === 'won') && mobile && (
        <HangmanMobileToolbar
          hintMask={hintMask}
          onHint={revealHint}
          hintsEnabled={phase === 'playing'}
          wrongCount={wrong}
          maxWrong={HANGMAN_MAX_WRONG}
          showGiveUp={phase === 'playing'}
          onGiveUp={() => endRun()}
          autoNext={autoNext}
          onAutoNextChange={setAutoNext}
          showHintRow={phase === 'playing'}
        />
      )}
      <div className={mobile ? 'mg-hangman-figure' : undefined}>
        <HangmanFigure wrong={wrong} />
      </div>
      <div
        role="img"
        aria-label={`Name so far: ${player.displayName.split('').map((ch) => {
          const up = ch.toUpperCase()
          return up < 'A' || up > 'Z' ? (ch === ' ' ? ', next word' : ch) : guessed.has(up) || phase === 'won' ? up : 'blank'
        }).join(' ')}`}
        className={`flex flex-wrap justify-center gap-1.5 text-2xl font-mono tracking-widest ${
          mobile ? 'mg-hangman-name' : 'my-4'
        }`}
      >
        {player.displayName.split('').map((ch, i) => {
          const up = ch.toUpperCase()
          const isLetter = up >= 'A' && up <= 'Z'
          const show = !isLetter || guessed.has(up) || phase === 'won'
          return (
            <span
              key={i}
              className={`min-w-[1.1rem] text-center border-b-2 ${
                isLetter ? 'border-line-dash' : 'border-transparent'
              } ${phase === 'won' && isLetter ? 'text-success font-semibold' : ''}`}
            >
              {show ? ch : ''}
            </span>
          )
        })}
      </div>

      {phase === 'playing' && (
        <>
          {!mobile && (
            <div className="mg-hints flex flex-wrap gap-2 justify-center mb-4">
              {HINTS.map((h) => {
                const used = (hintMask & (1 << h.bit)) !== 0
                return (
                  <Button size="xs"
                    key={h.bit}
                    disabled={used}
                    onClick={() => revealHint(h.bit)}
                    className="border-dashed border-line-dash font-normal text-inherit"
                  >
                    {h.label}
                  </Button>
                )
              })}
            </div>
          )}
          <div
            className={`space-y-1 text-sm text-center text-ink-4 mb-4 ${
              mobile ? 'mg-hangman-reveals' : 'min-h-[4.5rem]'
            }`}
          >
            {(hintMask & 1) !== 0 && <p>Conference: {player.conference}</p>}
            {(hintMask & 2) !== 0 && <p>Team: {player.team}</p>}
            {(hintMask & 4) !== 0 && <p>Position: {player.position}</p>}
            {(hintMask & 8) !== 0 && player.photoUrl && (
              <img
                src={player.photoUrl}
                alt=""
                className="w-20 h-20 mx-auto rounded-full object-cover object-top"
              />
            )}
          </div>
          <div
            className={`mg-keys grid grid-cols-7 sm:grid-cols-9 gap-1.5 max-w-md mx-auto ${
              mobile ? 'mg-hangman-keys' : 'mb-4'
            }`}
          >
            {LETTERS.map((L) => (
              <Button variant="ghost" size="bare"
                key={L}
                disabled={guessed.has(L)}
                onClick={() => onLetter(L)}
                className="py-2 sm:py-1.5 text-sm sm:text-xs font-semibold rounded bg-sunken-2 text-inherit hover:bg-track"
              >
                {L}
              </Button>
            ))}
          </div>
          {!mobile && (
            <Button variant="link" onClick={() => endRun()} className="text-danger block mx-auto text-sm">
              Give up
            </Button>
          )}
        </>
      )}

      {phase === 'won' && (
        <div className="text-center">
          <p className="text-success font-semibold mb-2">
            Correct! <span className="text-ink-2">{player.displayName}</span>
          </p>
          <NextPlayer countdown={countdown} onNext={goNext} />
        </div>
      )}
    </>
  )

  const runOver = (
    <>
      <MinigameRunOverSummary bestStreak={runEnd.finalScore} hintsUsed={lastRunHints} />
      {runReveal ? <MinigameAnswerReveal player={runReveal} /> : null}
    </>
  )

  return (
    <MinigamePage
      slug="hangman"
      title="Hangman"
      subtitle="Guess the NBA player — build a streak"
      stats={[
        { label: 'Streak', value: streak.currentStreak },
        { label: 'Best this run', value: streak.bestStreak },
        { label: 'Hints used', value: streak.runHintsUsed },
      ]}
      controls={phase !== 'lobby' && <AutoNextToggle checked={autoNext} onChange={setAutoNext} label="Auto next (3s)" />}
      lobby={phase === 'lobby' || !player}
      runOver={runOver}
      onStart={startNewGame}
      board={board}
      boardClassName="p-6"
      leaderboardDescription="Top 5 best streaks (fewer hints wins ties)"
      runEnd={runEnd}
    />
  )
}
