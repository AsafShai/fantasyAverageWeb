import { FoldTitle } from './FoldTitle'
import { useSectionOpen } from '../hooks/useSectionOpen'
import { useState } from 'react'
import { PlayerTrendChart } from './PlayerTrendChart'
import type { CustomDateRange, TimePeriod } from '../types/api'
import { LOW_SAMPLE_GP } from '../utils/trendBaseline'
import { summarize, trendChange, fmtValue, fmtDelta, fmtMadeAtt, type CardMode } from '../utils/playerTrendsSummary'
import { usePlayerTrends } from '../hooks/usePlayerTrends'
import { Card, Heading, Button } from '../ui'

const MODE_LABEL: Partial<Record<CardMode, string>> = { minutes: 'Minutes', usage: 'Usage' }

function Skeleton() {
  return (
    <div className="h-[300px] sm:h-[320px] animate-pulse">
      <div className="h-5 w-40 bg-track rounded mb-4" />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-16 bg-track rounded-lg" />
        ))}
      </div>
      <div className="h-[180px] bg-track rounded-lg" />
    </div>
  )
}

interface Props {
  playerId: number
  /** This league's scoring categories; the counting ones get a row of their own. */
  categories?: string[]
  /** Reverse-scored categories (fewer is better, e.g. TO). */
  reverseCategories?: string[]
  /** The page's time frame; Trends compares that recent stretch to the season. */
  timePeriod?: TimePeriod
  customRange?: CustomDateRange | null
}

export default function PlayerTrendsCard({ playerId, categories, reverseCategories, timePeriod = 'season', customRange = null }: Props) {
  const [open, toggle] = useSectionOpen('trends')
  // which stat's chart is open; clicking the open one again closes it
  const [mode, setMode] = useState<CardMode | null>('minutes')
  const { log, error, is404, isLoading, refetch, windowDays, fallback, availableShootingStats, modes, reverse } =
    usePlayerTrends({ playerId, categories, reverseCategories, timePeriod, customRange })

  return (
    <Card className="mt-6 p-5 sm:p-6">
      <Heading className={open ? 'mb-3' : ''}>
        <FoldTitle open={open} onToggle={toggle}>Trends</FoldTitle>
      </Heading>
      {open && (<>

      {isLoading && <Skeleton />}

      {!isLoading && error && (
        <div className="h-[300px] sm:h-[320px] flex items-center justify-center text-center px-4">
          {is404 ? (
            <p className="text-sm text-muted">No game log this season.</p>
          ) : (
            <div className="text-sm text-muted">
              Failed to load trends.{' '}
              <Button variant="link" onClick={() => refetch()}>
                Retry
              </Button>
            </div>
          )}
        </div>
      )}

      {!isLoading && !error && log && (() => {
        const windowGames = log.games.filter((g) => g.game_date >= log.window_start).length
        const partial = windowGames < LOW_SAMPLE_GP
        return (
        <>
          <div className="mb-3">
            <p className="text-xs text-muted">
              Last {windowDays} days vs season · {windowGames} {windowGames === 1 ? 'game' : 'games'}
              {partial && <span className="ml-1.5 text-3xs font-semibold px-1.5 py-0.5 rounded bg-sunken-2 text-muted">partial</span>}
              <span className="hidden sm:inline"> · Click a stat for its game-by-game chart</span>
            </p>
          </div>
          {fallback && (
            <p className="-mt-2 mb-3 text-xs text-faint">
              {fallback === 'season'
                ? 'Full Season has no recent stretch to compare, so Trends shows the last 15 days.'
                : 'Trends compares a stretch that ends on the latest game day, so for this range it shows the last 15 days.'}
            </p>
          )}

          <p className="sm:hidden text-xs text-muted mb-2">Tap a stat for its game-by-game chart</p>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-4">
            {modes.map((key) => {
              const s = summarize(log, key)
              const open = mode === key
              const change = trendChange(s.delta, key, reverse)
              const deltaClass = change === 'none'
                ? 'text-muted'
                : change === 'good'
                  ? 'bg-chip-emerald text-good-strong font-bold'
                  : 'bg-chip-red text-danger font-bold'
              const label = MODE_LABEL[key] ?? key
              const madeAtt = fmtMadeAtt(s.windowShooting)
              return (
                <Button variant="plain" size="bare"
                  key={key}
                 
                  aria-expanded={open}
                  onClick={() => setMode(open ? null : key)}
                  title={`${label}: season ${fmtValue(s.seasonValue, key)}, last ${windowDays}d ${fmtValue(s.windowValue, key)}. ${open ? 'Click to close the chart' : 'Click for the game-by-game chart'}`}
                  className={`group text-left rounded-lg border px-2.5 py-2 ${
                    open
                      ? 'border-accent ring-1 ring-accent bg-selected'
                      : 'border-line bg-sunken hover:border-focus hover:bg-surface'
                  }`}
                >
                  <span className="flex items-center justify-between gap-1">
                    <span className="text-3xs uppercase tracking-wide text-muted">{label}</span>
                    <svg
                      viewBox="0 0 8 10"
                      aria-hidden="true"
                      className={`w-2 h-2.5 transition-transform ${open ? 'rotate-90 text-link' : 'text-faint group-hover:text-focus'}`}
                    >
                      <path d="M0 0 L8 5 L0 10 Z" fill="currentColor" />
                    </svg>
                  </span>
                  <span className="block text-base font-semibold text-ink tabular-nums">{fmtValue(s.windowValue, key)}</span>
                  {madeAtt && (
                    <span className="block text-3xs text-muted tabular-nums" title={`Per game, last ${windowDays} days`}>
                      {madeAtt}
                    </span>
                  )}
                  <span className={`inline-block mt-0.5 rounded-full px-1.5 py-0.5 text-2xs tabular-nums ${deltaClass}`}>
                    {fmtDelta(s.delta, key)}
                  </span>
                </Button>
              )
            })}
          </div>

          {mode && (
            <PlayerTrendChart playerId={playerId} playerName={log.player_name} mode={mode} windowDays={windowDays} qualifiedStats={availableShootingStats} />
          )}
        </>
        )
      })()}
      </>)}
    </Card>
  )
}
