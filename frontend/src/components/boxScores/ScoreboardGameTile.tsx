import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { BoxScoreGame, BoxTeamSide } from '../../types/boxScore'
import { gameClockLabel } from './tipTime'
import './boxScoreSections.css'
import './scoreboardGameTile.css'

export interface ScoreboardGameTileData {
  game: BoxScoreGame
  selected: boolean
  hideScores: boolean
  mineCount: number | null
}

function TileTeam({ team, won }: { team: BoxTeamSide; won: boolean }) {
  return (
    <span className="bxs-game-team" data-won={won || undefined}>
      <span className="bxs-game-logo">
        {team.logo && <img src={team.logo} alt="" />}
      </span>
      <span className="bxs-game-abbr">{team.abbreviation}</span>
    </span>
  )
}

function ScoreboardGameTile({ game, selected, hideScores, mineCount, startsRow, onSelect }: ScoreboardGameTileData & {
  startsRow?: boolean
  onSelect: () => void
}) {
  const scheduled = game.status === 'scheduled'
  const hidden = hideScores && !scheduled
  const showScores = !scheduled && !hidden
  const showWinner = showScores && game.status === 'final' && game.away.score != null && game.home.score != null
  const clock = gameClockLabel(game.status, game.status_detail, game.start_time, hidden)
  const teamLabel = (team: BoxTeamSide) => `${team.abbreviation}${showScores && team.score != null ? ` ${team.score}` : ''}`
  const fantasyLabel = mineCount != null && mineCount > 0 ? `${mineCount} from your team` : ''
  const label = [clock, `${teamLabel(game.away)} at ${teamLabel(game.home)}`, hidden ? 'Score hidden' : '', fantasyLabel].filter(Boolean).join(' · ')

  return (
    <button
      type="button"
      className="bxs-surface bxs-game-tile"
      data-row-start={startsRow || undefined}
      aria-label={label}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span className="bxs-game-status" data-live={game.status === 'live' || undefined}>{clock}</span>
      <span className="bxs-game-matchup">
        <TileTeam team={game.away} won={showWinner && game.away.winner} />
        {scheduled ? (
          <span role="img" className="bxs-game-placeholder">vs</span>
        ) : hidden ? (
          <span className="bxs-game-placeholder" aria-label="Score hidden">
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
              <rect x="3.5" y="7" width="9" height="6" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
            </svg>
            Score hidden
          </span>
        ) : (
          <span className="bxs-game-score">
            <span data-won={(showWinner && game.away.winner) || undefined}>{game.away.score ?? '–'}</span>
            <span className="bxs-game-score-separator" aria-hidden="true">–</span>
            <span data-won={(showWinner && game.home.winner) || undefined}>{game.home.score ?? '–'}</span>
          </span>
        )}
        <TileTeam team={game.home} won={showWinner && game.home.winner} />
      </span>
      <span className="bxs-game-footer">
        {fantasyLabel && <span className="bxs-game-mine">{fantasyLabel}</span>}
      </span>
    </button>
  )
}

function balancedRows(tileCount: number, columns: number | null) {
  const starts = new Set<number>()
  if (!columns || !tileCount) return { starts, offset: 0 }

  const rows = Math.ceil(tileCount / columns)
  const perRow = Math.floor(tileCount / rows)
  const extra = tileCount % rows
  for (let row = 1; row < rows; row++) {
    starts.add(row * perRow + Math.min(row, extra))
  }
  const firstRowSize = perRow + (extra > 0 ? 1 : 0)
  return { starts, offset: (columns - firstRowSize) / 2 }
}

function nextClippedGame(rail: HTMLDivElement) {
  const { right } = rail.getBoundingClientRect()
  return Array.from(rail.querySelectorAll<HTMLButtonElement>('.bxs-game-tile'))
    .find(tile => tile.getBoundingClientRect().right > right + 1)
}

export function ScoreboardGames({ cards, onToggleGame, swipeOnly = false }: {
  cards: ScoreboardGameTileData[]
  onToggleGame: (gameId: string) => void
  swipeOnly?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState<number | null>(null)
  const [canSwipe, setCanSwipe] = useState(false)
  const [hasMore, setHasMore] = useState(false)

  useEffect(() => {
    const rail = ref.current
    if (!rail || typeof ResizeObserver === 'undefined') return

    // Read the resolved auto-fill tracks so CSS owns tile size and spacing.
    const observer = new ResizeObserver(() => {
      const style = getComputedStyle(rail)
      const grid = style.display === 'grid'
      const overflowing = !grid && rail.scrollWidth > rail.clientWidth + 1
      setColumns(grid ? style.gridTemplateColumns.split(/\s+/).length : null)
      setCanSwipe(overflowing)
      setHasMore(overflowing && Boolean(nextClippedGame(rail)))
    })
    observer.observe(rail)
    if (rail.firstElementChild) observer.observe(rail.firstElementChild)
    return () => observer.disconnect()
  }, [cards.length])

  function scrollToNextGame() {
    const rail = ref.current
    if (!rail) return
    const next = nextClippedGame(rail)
    if (!next) return

    const inset = Number.parseFloat(getComputedStyle(rail).scrollPaddingLeft) || 0
    const tile = next.getBoundingClientRect()
    const bounds = rail.getBoundingClientRect()
    rail.scrollBy({
      left: Math.max(tile.left - bounds.left - inset, tile.right - bounds.right),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  }

  const { starts, offset } = balancedRows(cards.length, columns)
  return (
    <div className="bxs-game-frame">
      {canSwipe && (
        <div className="bxs-game-guide">
          <span>{cards.length} {cards.length === 1 ? 'game' : 'games'}</span>
          {hasMore && (
            <button type="button" className="bxs-game-more" aria-label="Swipe for more games: scroll to next game" onClick={scrollToNextGame}>
              Swipe for more
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 4 4 4-4 4" />
              </svg>
            </button>
          )}
        </div>
      )}
      <div
        ref={ref}
        className={`bxs-game-rail ${swipeOnly ? 'mr-noscroll' : 'bxs-game-grid'}`}
        style={{ '--bxs-game-offset': offset } as CSSProperties}
        role="group"
        aria-label="Games"
        onScroll={canSwipe ? event => setHasMore(Boolean(nextClippedGame(event.currentTarget))) : undefined}
      >
        {cards.map((card, index) => (
          <ScoreboardGameTile
            key={card.game.game_id}
            {...card}
            startsRow={starts.has(index)}
            onSelect={() => onToggleGame(card.game.game_id)}
          />
        ))}
      </div>
    </div>
  )
}
