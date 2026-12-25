import type { ReactNode } from 'react'
import SlateDatePicker from '../../components/boxScores/SlateDatePicker'
import { ScoreboardGames, type ScoreboardGameTileData } from '../../components/boxScores/ScoreboardGameTile'
import { Segmented } from '../../ui'
import { WeightedMark } from '../../components/WeightedMark'
import './nba.css'

interface MobileBoxScoresProps {
  noSpoilers: boolean
  onNoSpoilers: (next: boolean) => void
  date: string
  dateLabel: string
  min?: string
  max?: string
  prevDate: string | null
  nextDate: string | null
  /** Shown when the slate is not today and today is in season. */
  showToday: boolean
  onGoTo: (date: string) => void
  onGoToday: () => void
  /** Spinner / error / "No NBA games" for the slate. */
  status: ReactNode
  cards: ScoreboardGameTileData[] | null
  onToggleGame: (gameId: string) => void
  /** The open game's box (or its spinner / error). */
  panel: ReactNode
  /** Lines of the night and My players, as on desktop. */
  extras: ReactNode
}

/**
 * Box Scores on a phone (step 5): Full box / No spoilers, date stepper, game
 * cards with logos and team colours scrolling sideways, then the open game's
 * box under the cards. Data and URL (?date, ?game) stay in pages/BoxScores.
 */
export default function MobileBoxScores(props: MobileBoxScoresProps) {
  const { noSpoilers, onNoSpoilers, date, dateLabel, min, max, prevDate, nextDate, showToday, onGoTo, onGoToday, status, cards, onToggleGame, panel, extras } = props
  return (
    <div className="mr-root mr-page" data-testid="mobile-box-scores">
      <div className="mr-nba-head">
        <div className="flex items-center gap-2">
          <h1 className="mr-page-title mr-gradient-text">Box Scores</h1>
          {!noSpoilers && <WeightedMark />}
        </div>
        <p className="mr-nba-lede">
          {noSpoilers ? 'Names only. Scores and stats stay hidden.' : 'Every NBA game on the slate, with the full box.'}
        </p>
      </div>

      <Segmented
        label="Spoiler visibility"
        options={[{ value: 'full', label: 'Full box' }, { value: 'hide', label: '🚫 No spoilers' }]}
        value={noSpoilers ? 'hide' : 'full'}
        onChange={(v) => onNoSpoilers(v === 'hide')}
        className="mr-nba-grow-0"
      />

      <div className="mr-nba-datenav">
        <button type="button" className="mr-btn mr-nba-sq" aria-label="Previous day" disabled={!prevDate} onClick={() => prevDate && onGoTo(prevDate)}>‹</button>
        <SlateDatePicker date={date} label={dateLabel} min={min} max={max} onChange={onGoTo} />
        <button type="button" className="mr-btn mr-nba-sq" aria-label="Next day" disabled={!nextDate} onClick={() => nextDate && onGoTo(nextDate)}>›</button>
        {showToday && <button type="button" className="mr-btn mr-nba-today" onClick={onGoToday}>Today</button>}
      </div>

      {status}

      {cards && cards.length > 0 && (
        <>
          {extras}
          <ScoreboardGames key={date} cards={cards} onToggleGame={onToggleGame} swipeOnly />
          {panel}
        </>
      )}
    </div>
  )
}
