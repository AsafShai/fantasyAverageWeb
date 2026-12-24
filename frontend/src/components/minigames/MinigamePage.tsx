import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { GameSlug } from '../../minigames/types'
import type { useRunEnd } from '../../minigames/useRunEnd'
import { useMobileRedesign } from '../../mobile/flag'
import MinigamePageMobile from '../../mobile/minigames/MinigamePageMobile'
import { Button, Card, Heading, cx } from '../../ui'
import LeaderboardCard from './LeaderboardCard'
import NameEntryModal from './NameEntryModal'

/**
 * The page around a game: title, streak line, the round or Start New Game, the
 * leaderboard and the name entry window. Each game keeps its own rules and
 * hands its board in; phones get the same pieces in the phone layout.
 */
export default function MinigamePage({
  slug, title, subtitle, stats, controls, lobby, runOver, onStart, board, boardClassName, leaderboardDescription, runEnd, wide = false, children,
}: {
  slug: GameSlug
  title: string
  subtitle: string
  /** Streak line; the first is the live one. */
  stats: { label: string; value: number }[]
  /** Desktop only: beside the streak line. On a phone they sit on the board. */
  controls?: ReactNode
  /** Start New Game, or a round in progress. */
  lobby: boolean
  /** Above Start New Game: the last run's result. */
  runOver: ReactNode
  onStart: () => void
  board: ReactNode
  boardClassName?: string
  leaderboardDescription: string
  runEnd: ReturnType<typeof useRunEnd>
  wide?: boolean
  children?: ReactNode
}) {
  const mobile = useMobileRedesign()
  const modals = (
    <>
      <NameEntryModal
        open={runEnd.showNameModal}
        bestStreak={runEnd.pendingScore ?? 0}
        submitting={runEnd.submitting}
        error={runEnd.submitError}
        onSubmit={runEnd.submitName}
        onDismiss={runEnd.dismissModal}
      />
      {children}
    </>
  )

  if (mobile) {
    return (
      <MinigamePageMobile
        slug={slug} title={title} subtitle={subtitle} stats={stats} lobby={lobby} runOver={runOver}
        onStart={onStart} board={board} leaderboardDescription={leaderboardDescription}
      >
        {modals}
      </MinigamePageMobile>
    )
  }

  return (
    <div className={cx('mx-auto px-4 pb-12', wide ? 'max-w-6xl' : 'max-w-5xl')}>
      <div className="mb-4">
        <Link to="/minigames" className="text-sm text-link hover:underline">← Minigames</Link>
      </div>
      <div className="flex flex-col lg:flex-row gap-6">
        <div className="min-w-0 flex-1">
          <Heading as="h1" size="hero" brand className="mb-1">{title}</Heading>
          <p className="text-ink-4 mb-4">{subtitle}</p>
          <div className="flex flex-wrap items-center gap-4 text-sm mb-4">
            {stats.map((s, i) => (
              <span key={s.label} className={i === 0 ? 'font-semibold' : 'text-muted'}>{s.label}: {s.value}</span>
            ))}
            {controls}
          </div>
          {lobby ? (
            <Card look="outlined" className="text-center p-8">
              {runOver}
              <Button variant="primary" size="lg" onClick={onStart}>Start New Game</Button>
            </Card>
          ) : (
            <Card look="outlined" className={boardClassName}>{board}</Card>
          )}
        </div>
        <div className="lg:w-72 shrink-0">
          <LeaderboardCard gameSlug={slug} description={leaderboardDescription} />
        </div>
      </div>
      {modals}
    </div>
  )
}
