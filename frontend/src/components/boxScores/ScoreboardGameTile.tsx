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

export default function ScoreboardGameTile({ game, selected, hideScores, mineCount, startsRow, onSelect }: ScoreboardGameTileData & {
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
          <span className="bxs-game-placeholder">vs</span>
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

export function ScoreboardGameGrid({ cards, onToggleGame }: {
  cards: ScoreboardGameTileData[]
  onToggleGame: (gameId: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState<number | null>(null)

  useEffect(() => {
    const grid = ref.current
    if (!grid || typeof ResizeObserver === 'undefined') return

    // Read the resolved auto-fill tracks so CSS owns tile size and spacing.
    const observer = new ResizeObserver(() => {
      const style = getComputedStyle(grid)
      setColumns(style.display === 'grid' ? style.gridTemplateColumns.split(/\s+/).length : null)
    })
    observer.observe(grid)
    return () => observer.disconnect()
  }, [])

  const { starts, offset } = balancedRows(cards.length, columns)
  return (
    <div
      ref={ref}
      className="bxs-game-rail bxs-game-grid"
      style={{ '--bxs-game-offset': offset } as CSSProperties}
      role="group"
      aria-label="Games"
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
  )
}
