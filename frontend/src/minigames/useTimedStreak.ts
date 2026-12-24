import { useCallback, useState } from 'react'
import { createStreakState, onRoundLoss, onRoundWin } from './streak'
import type { GameSlug, MinigamePlayer } from './types'
import { useRunEnd } from './useRunEnd'

/** How long "Correct!" shows before the next player. */
const NEXT_AFTER_MS = 650

/**
 * A game of quick rounds against the clock: a right answer brings the next
 * player, a wrong one or the end of the time ends the run.
 */
export function useTimedStreak(slug: GameSlug, pickPlayer: (excludeId?: string) => MinigamePlayer | null) {
  const runEnd = useRunEnd(slug)
  const [phase, setPhase] = useState<'lobby' | 'playing'>('lobby')
  const [player, setPlayer] = useState<MinigamePlayer | null>(null)
  const [timerKey, setTimerKey] = useState(0)
  const [streak, setStreak] = useState(createStreakState())
  const [reveal, setReveal] = useState<MinigamePlayer | null>(null)
  const [roundOk, setRoundOk] = useState(false)

  const startRound = useCallback((excludeId?: string) => {
    const next = pickPlayer(excludeId)
    if (!next) return
    setPlayer(next)
    setTimerKey((k) => k + 1)
    setRoundOk(false)
    setPhase('playing')
  }, [pickPlayer])

  const startNewGame = () => {
    runEnd.clearFinal()
    setReveal(null)
    setStreak(createStreakState())
    startRound()
  }

  const endRun = () => {
    setReveal(player)
    setPhase('lobby')
    void runEnd.handleRunEnd({ bestStreak: streak.bestStreak })
    setStreak(onRoundLoss(streak))
  }

  const answer = (right: (player: MinigamePlayer) => boolean) => {
    if (phase !== 'playing' || !player || roundOk) return
    if (!right(player)) return endRun()
    setStreak(onRoundWin(streak))
    setRoundOk(true)
    window.setTimeout(() => startRound(player.id), NEXT_AFTER_MS)
  }

  return {
    runEnd, player, timerKey, reveal, roundOk, startNewGame, endRun, answer,
    lobby: phase === 'lobby' || !player,
    stats: [
      { label: 'Streak', value: streak.currentStreak },
      { label: 'Best', value: streak.bestStreak },
    ],
  }
}
