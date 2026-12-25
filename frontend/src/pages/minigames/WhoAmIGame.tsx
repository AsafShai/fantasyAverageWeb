import { useCallback, useMemo, useState } from 'react'
import MinigameAnswerReveal from '../../components/minigames/MinigameAnswerReveal'
import MinigamePage from '../../components/minigames/MinigamePage'
import NextPlayer from '../../components/minigames/NextPlayer'
import MinigameRunOverSummary from '../../components/minigames/MinigameRunOverSummary'
import AutoNextToggle from '../../components/minigames/AutoNextToggle'
import WhoAmIMobileToolbar from '../../components/minigames/WhoAmIMobileToolbar'
import WhoAmIFeedbackLegend from '../../components/minigames/WhoAmIFeedbackLegend'
import {
  NbaConferenceDivisionMapDialog,
  NbaMapInfoButton,
} from '../../components/minigames/NbaConferenceDivisionMapDialog'
import PlayerPicker from '../../components/minigames/PlayerPicker'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import { getErrorMessage } from '../../utils/errorMessage'
import { useConferenceDivisionTree } from '../../minigames/conferenceDivisionTree'
import { useMinigamePlayers } from '../../minigames/useMinigamePlayers'
import { pickRandomPlayer } from '../../minigames/players'
import { createStreakState, incrementHints, onRoundLoss, onRoundWin } from '../../minigames/streak'
import { useAutoNext } from '../../minigames/useAutoNext'
import { useRunEnd } from '../../minigames/useRunEnd'
import { computeWhoAmIFeedback, WHO_AM_I_COLUMNS } from '../../minigames/whoAmIFeedback'
import { computeWhoAmIMapExclusions } from '../../minigames/whoAmIMapExclusions'
import {
  WHO_AM_I_MAX_GUESSES,
  type MinigamePlayer,
  type WhoAmIColumnKey,
  type WhoAmIGuessRow,
} from '../../minigames/types'
import { useMobileRedesign } from '../../mobile/flag'
import { useSheetHistory, Button, Table, announce } from '../../ui'
import { GUESS_FILL } from '../../ui/tones'

function cellClass(state: string) {
  if (state === 'correct') return `${GUESS_FILL.match} text-title-green`
  if (state === 'close') return `${GUESS_FILL.close} text-title-amber`
  return 'bg-track text-ink-3'
}

/** The cell's colour and arrow in words. */
function spokenState(state: string, dir?: 'higher' | 'lower') {
  const match = state === 'correct' ? 'match' : state === 'close' ? 'close' : 'wrong'
  return dir ? `${match}, his is ${dir}` : match
}

function dirArrow(dir?: 'higher' | 'lower') {
  if (dir === 'higher') return ' ↑'
  if (dir === 'lower') return ' ↓'
  return ''
}

function ColumnHeader({
  colKey,
  label,
  onOpenMap,
}: {
  colKey: WhoAmIColumnKey
  label: string
  onOpenMap: () => void
}) {
  const showInfo = colKey === 'conference' || colKey === 'division'
  return (
    <th scope="col" className="p-1 text-center">
      <span className="inline-flex items-center justify-center gap-0.5 min-h-5">
        {label}
        {showInfo ? <NbaMapInfoButton onOpen={onOpenMap} /> : <span className="inline-block w-5" aria-hidden />}
      </span>
    </th>
  )
}

function WhoAmIMobileField({
  label,
  showInfo,
  onOpenMap,
  display,
  state,
  dir,
  compact = false,
}: {
  label: string
  showInfo: boolean
  onOpenMap: () => void
  display: string
  state: string
  dir?: 'higher' | 'lower'
  compact?: boolean
}) {
  return (
    <div
      className={`mg-whoami-field flex h-full flex-col ${compact ? 'min-h-[2.65rem]' : 'min-h-[3.5rem]'}`}
    >
      <div
        className={`flex shrink-0 items-center justify-between gap-0.5 font-medium uppercase leading-none tracking-wide text-muted ${
          compact
            ? 'mb-0.5 h-4 text-4xs'
            : 'mb-1 h-5 text-3xs'
        }`}
      >
        <span className="min-w-0 truncate">{label}</span>
        <span
          className={`flex shrink-0 items-center justify-center ${compact ? 'h-4 w-4' : 'h-5 w-5'}`}
        >
          {showInfo ? <NbaMapInfoButton onOpen={onOpenMap} /> : null}
        </span>
      </div>
      <div
        className={`flex flex-1 items-center justify-center text-center leading-tight ${cellClass(state)} ${
          compact
            ? 'min-h-[1.4rem] rounded px-1 py-0.5 text-3xs'
            : 'min-h-[2.25rem] rounded-md px-1.5 py-1 text-xs'
        }`}
      >
        <span className="break-words">
          {display}
          <span aria-hidden="true">{dirArrow(dir)}</span>
          <span className="sr-only">, {spokenState(state, dir)}</span>
        </span>
      </div>
    </div>
  )
}

export default function WhoAmIGame() {
  const { players, isLoading, error } = useMinigamePlayers()
  const runEnd = useRunEnd('who-am-i')
  const mobile = useMobileRedesign()
  // On a phone the map is a bottom sheet in browser history (back closes it).
  const mapSheet = useSheetHistory('nba-map')
  const tree = useConferenceDivisionTree(players)

  const [phase, setPhase] = useState<'lobby' | 'playing' | 'won'>('lobby')
  const [secret, setSecret] = useState<MinigamePlayer | null>(null)
  const [rows, setRows] = useState<WhoAmIGuessRow[]>([])
  const [photoHint, setPhotoHint] = useState(false)
  const [streak, setStreak] = useState(createStreakState())
  const [dialogOpen, setDialogOpen] = useState(false)
  const [lastRunHints, setLastRunHints] = useState<number | null>(null)
  const [hintNotice, setHintNotice] = useState(false)
  const mapOpen = mobile ? mapSheet.open : dialogOpen
  const setMapOpen = (v: boolean) => {
    if (!mobile) setDialogOpen(v)
    else if (v) mapSheet.show()
    else mapSheet.hide()
  }

  const clueExclusions = useMemo(
    () => computeWhoAmIMapExclusions(players, rows),
    [players, rows],
  )

  const startRound = useCallback(
    (excludeId?: string) => {
      if (!players.length) return
      setSecret(pickRandomPlayer(players, excludeId))
      setRows([])
      setPhotoHint(false)
      setPhase('playing')
    },
    [players],
  )

  const startNewGame = () => {
    runEnd.clearFinal()
    setLastRunHints(null)
    setHintNotice(false)
    setStreak(createStreakState())
    startRound()
  }

  const endRun = useCallback(
    (s = streak) => {
      setLastRunHints(s.minHintsForBestTie ?? s.runHintsUsed)
      setPhase('lobby')
      void runEnd.handleRunEnd({
        bestStreak: s.bestStreak,
        hintsUsed: s.minHintsForBestTie ?? s.runHintsUsed,
      })
      setStreak(onRoundLoss(s))
    },
    [runEnd, streak],
  )

  const goNext = useCallback(() => startRound(secret?.id), [secret?.id, startRound])

  const { autoNext, setAutoNext, countdown } = useAutoNext(phase === 'won', goNext)

  const onGuess = (guess: MinigamePlayer) => {
    if (phase !== 'playing' || !secret) return
    if (rows.some((r) => r.guessedPlayerId === guess.id)) return

    if (guess.id === secret.id) {
      const feedback = computeWhoAmIFeedback(secret, guess)
      setRows((r) => [...r, feedback])
      const next = onRoundWin(streak)
      setStreak(next)
      setPhase('won')
      return
    }

    const feedback = computeWhoAmIFeedback(secret, guess)
    announce(`${feedback.guessedName}: ${WHO_AM_I_COLUMNS.map(c => `${c.label} ${feedback.display[c.key]} ${spokenState(feedback.feedback[c.key].state, feedback.feedback[c.key].dir)}`).join(', ')}`)
    const nextRows = [...rows, feedback]
    setRows(nextRows)
    if (nextRows.length >= WHO_AM_I_MAX_GUESSES) {
      endRun()
    }
  }

  const usePhotoHint = () => {
    if (photoHint || phase !== 'playing') return
    setPhotoHint(true)
    setStreak((s) => incrementHints(s))
    setHintNotice(true)
  }

  if (isLoading) return <LoadingSpinner />
  if (error || !players.length) return <ErrorMessage message={getErrorMessage(error, 'Failed to load players')} />

  const inRound = phase === 'playing' || phase === 'won'
  const controls = inRound && (
    <>
      <AutoNextToggle checked={autoNext} onChange={setAutoNext} label="Auto next (3s)" />
      <button type="button" onClick={() => setMapOpen(true)} className="text-link hover:underline inline-flex items-center gap-1">
        <span aria-hidden>ⓘ</span> View map
      </button>
    </>
  )

  const photoHintButton = (
    <Button size="xs"
      disabled={photoHint || phase !== 'playing'}
      onClick={usePhotoHint}
      className="border-dashed border-line-dash px-3 py-2 font-normal text-inherit"
    >
      Photo hint
    </Button>
  )
  const giveUpButton =
    phase === 'playing' ? (
      <Button variant="link" onClick={() => endRun()} className="text-danger text-sm">
        Give up
      </Button>
    ) : null

  const board = secret && (
    <>
      <WhoAmIFeedbackLegend />
      {!mobile && (
        <div className="flex flex-wrap items-center gap-3">
          {photoHintButton}
          {giveUpButton}
        </div>
      )}
      <PlayerPicker
        players={players}
        excludeIds={rows.map((r) => r.guessedPlayerId)}
        hideHeadshot={photoHint}
        disabled={phase !== 'playing'}
        onGuess={onGuess}
      />
      {hintNotice && (
        <p className="text-xs text-warning-strong" role="status">
          Photo hint used — counts toward your hint total for the leaderboard.
        </p>
      )}

      {photoHint && secret.photoUrl && (
        <img
          src={secret.photoUrl}
          alt="Hint"
          className="w-24 h-24 rounded-full object-cover object-top"
        />
      )}

      {/* Desktop guess table */}
      <Table aria-label="Your guesses" size="own" head="own" className="text-xs" boxClassName="hidden sm:block">
        <thead>
          <tr className="text-left text-muted">
            <th scope="col" className="p-1">Guess</th>
            {WHO_AM_I_COLUMNS.map((c) => (
              <ColumnHeader
                key={c.key}
                colKey={c.key}
                label={c.label}
                onOpenMap={() => setMapOpen(true)}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.guessedPlayerId}>
              <th scope="row" className="ui-row-name p-1 font-medium whitespace-nowrap">{row.guessedName}</th>
              {WHO_AM_I_COLUMNS.map((c) => {
                const cell = row.feedback[c.key]
                return (
                  <td key={c.key} className="p-1">
                    <div
                      className={`rounded px-1 py-1 text-center whitespace-nowrap ${cellClass(cell.state)}`}
                    >
                      {row.display[c.key]}
                      <span aria-hidden="true">{dirArrow(cell.dir)}</span>
                      <span className="sr-only">, {spokenState(cell.state, cell.dir)}</span>
                    </div>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </Table>

      {mobile && inRound && (
        <WhoAmIMobileToolbar
          guessCount={rows.length}
          maxGuesses={WHO_AM_I_MAX_GUESSES}
          photoHintUsed={photoHint}
          canPhotoHint={phase === 'playing'}
          onPhotoHint={usePhotoHint}
          showGiveUp={phase === 'playing'}
          onGiveUp={() => endRun()}
          autoNext={autoNext}
          onAutoNextChange={setAutoNext}
          onOpenMap={() => setMapOpen(true)}
        />
      )}

      {/* Mobile guess cards — newest first */}
      <div className="mg-whoami-guess-list sm:hidden space-y-1.5">
        {[...rows].reverse().map((row) => (
          <div
            key={row.guessedPlayerId}
            className="mg-whoami-guess-card rounded-md border border-line p-2"
          >
            <p className="mb-1 truncate font-semibold text-2xs leading-tight text-ink">
              {row.guessedName}
            </p>
            <div className="grid grid-cols-2 items-stretch gap-x-1.5 gap-y-1 text-xs">
              {WHO_AM_I_COLUMNS.map((c) => {
                const cell = row.feedback[c.key]
                const showInfo = c.key === 'conference' || c.key === 'division'
                return (
                  <WhoAmIMobileField
                    key={c.key}
                    compact
                    label={c.label}
                    showInfo={showInfo}
                    onOpenMap={() => setMapOpen(true)}
                    display={row.display[c.key]}
                    state={cell.state}
                    dir={cell.dir}
                  />
                )
              })}
            </div>
          </div>
        ))}
      </div>

      {!mobile && (
        <p className="text-xs text-faint text-center sm:text-left">
          Guesses: {rows.length}/{WHO_AM_I_MAX_GUESSES}
        </p>
      )}

      {phase === 'won' && (
        <div className="text-center pt-2">
          <p className="text-success font-semibold mb-2">You got it — {secret.displayName}!</p>
          <NextPlayer countdown={countdown} onNext={goNext} />
        </div>
      )}
    </>
  )
  const runOver = (
    <>
      <MinigameRunOverSummary bestStreak={runEnd.finalScore} hintsUsed={lastRunHints} />
      {secret && runEnd.finalScore != null ? <MinigameAnswerReveal player={secret} /> : null}
    </>
  )

  return (
    <MinigamePage
      slug="who-am-i"
      title="Who Am I?"
      subtitle={`Poeltl-style clues — ${WHO_AM_I_MAX_GUESSES} guesses`}
      stats={[
        { label: 'Streak', value: streak.currentStreak },
        { label: 'Best', value: streak.bestStreak },
        { label: 'Hints', value: streak.runHintsUsed },
      ]}
      controls={controls}
      lobby={phase === 'lobby' || !secret}
      runOver={runOver}
      onStart={startNewGame}
      board={board}
      boardClassName="space-y-4 p-4 sm:p-6"
      leaderboardDescription="Top 5 best streaks (fewer hints wins ties)"
      runEnd={runEnd}
      wide
    >
      <NbaConferenceDivisionMapDialog
        open={mapOpen}
        onOpenChange={setMapOpen}
        tree={tree}
        clueExclusions={clueExclusions}
        sheet={mobile}
      />
    </MinigamePage>
  )
}
