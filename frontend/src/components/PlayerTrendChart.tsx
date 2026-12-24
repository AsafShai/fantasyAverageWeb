import TrendGameLogChart from './TrendGameLogChart'
import type { ComponentProps } from 'react'
import type { CountingCategory } from '../types/api'
import { isCountingCategory } from '../utils/categoryTrends'
import type { CardMode } from '../utils/playerTrendsSummary'

type Chart = ComponentProps<typeof TrendGameLogChart>

/** The game-by-game chart of one stat tile on the player page. */
export function PlayerTrendChart({ playerId, playerName, mode, windowDays, qualifiedStats }: Pick<Chart, 'playerId' | 'playerName' | 'windowDays' | 'qualifiedStats'> & { mode: CardMode }) {
  const own = mode === 'minutes' || mode === 'usage'
  const counting = isCountingCategory(mode)
  return (
    <TrendGameLogChart
      playerId={playerId}
      playerName={playerName}
      mode={own ? mode : counting ? 'category' : 'shooting'}
      regressionMode="form"
      windowDays={windowDays}
      baselineSeasons={0}
      stat={own || counting ? undefined : mode}
      qualifiedStats={qualifiedStats}
      category={counting ? (mode as CountingCategory) : undefined}
    />
  )
}
