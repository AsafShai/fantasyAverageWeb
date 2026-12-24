import { useEffect, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { minigameEmoji } from '../../minigames/catalog'
import type { GameSlug } from '../../minigames/types'
import { ensureMobileFonts } from '../fonts'
import { PhoneButton, PhoneCard } from '../../ui'
import MobileLeaderboard from './MobileLeaderboard'
import './minigames.css'

interface Props {
  slug: GameSlug
  title: string
  subtitle: ReactNode
  /** Today's streak line ("Streak", "Best", "Hints used" …), as tiles; the first is the live one. */
  stats: { label: string; value: number }[]
  /** Lobby (Start New Game) vs a round in progress. */
  lobby: boolean
  /** Lobby: the run-over line and answer reveal, above Start New Game. */
  runOver?: ReactNode
  onStart: () => void
  /** The round itself (shared with desktop). */
  board?: ReactNode
  leaderboardDescription: string
  /** Name entry modal, map sheet … */
  children?: ReactNode
}

/**
 * Phone layout of MinigamePage: back link, title, one
 * game card (streak tiles, lobby or board, toggles) and the leaderboard card.
 * Each page keeps its game logic and hands the pieces in.
 */
export default function MinigamePageMobile({
  slug, title, subtitle, stats, lobby, runOver, onStart, board, leaderboardDescription, children,
}: Props) {
  const navigate = useNavigate()
  useEffect(() => ensureMobileFonts(), [])
  return (
    <div className="mr-root mr-page" data-testid="mobile-minigame">
      <button type="button" className="mr-link mr-mg-back" onClick={() => navigate('/minigames')}>
        ‹ Minigames
      </button>
      <div className="mr-mg-head">
        <h1 className="mr-h1">{title}</h1>
        <span className="mr-meta">{subtitle}</span>
      </div>
      <PhoneCard aria-label={`${title} game`}>
        <div className="mr-mg-stats">
          {stats.map((s, i) => (
            <div key={s.label} className={`mr-mg-stat ${i === 0 ? 'mr-on' : ''}`.trim()}>
              <b>{s.value}</b>
              <span>{s.label}</span>
            </div>
          ))}
        </div>
        {lobby ? (
          <div className="mr-mg-lobby">
            <span className="mr-mg-ball" aria-hidden="true">
              {minigameEmoji(slug)}
            </span>
            {runOver}
            <PhoneButton variant="primary" onClick={onStart}>Start New Game</PhoneButton>
          </div>
        ) : (
          <div className="mr-mg-board">{board}</div>
        )}
      </PhoneCard>
      <MobileLeaderboard gameSlug={slug} description={leaderboardDescription} />
      {children}
    </div>
  )
}
