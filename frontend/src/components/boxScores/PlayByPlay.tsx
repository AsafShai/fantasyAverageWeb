import { useId, useMemo, useState } from 'react'
import type { GameBoxScore } from '../../types/boxScore'
import { Toggle, tabKeys, tabProps, tabPanelProps } from '../../ui'
import { minePlayersIn, myPlayersInGame, periodName } from './playByPlayMatch'
import { PlayRow } from './playByPlayShared'

type PlayFilter = 'all' | 'scoring' | 'mine'

/** Tab value for the whole game, every quarter in one feed. */
const FULL_GAME = 0

/**
 * One game's play-by-play. The feed is newest first inside the quarter on
 * screen, so a live game and the end of a finished one open on the latest play.
 */
export function PlayByPlay({ game, mineIds }: { game: GameBoxScore; mineIds?: ReadonlySet<string> }) {
  const plays = game.plays ?? []
  const mine = useMemo(() => myPlayersInGame(game, mineIds), [game, mineIds])
  const periods = [...new Set(plays.map(play => play.period).filter(period => period > 0))].sort((a, b) => a - b)
  const latest = periods[periods.length - 1] ?? 0
  const [chosenPeriod, setChosenPeriod] = useState<number | null>(null)
  const [filter, setFilter] = useState<PlayFilter>('all')
  const [open, setOpen] = useState(true)
  const tabsId = useId()
  const fullGame = chosenPeriod === FULL_GAME
  const period = fullGame ? FULL_GAME : chosenPeriod != null && periods.includes(chosenPeriod) ? chosenPeriod : latest
  const inPeriod = fullGame ? plays : plays.filter(play => play.period === period)
  const tabLabel = (item: number) => (item === FULL_GAME ? 'Full' : periodName(item))
  const mineInPeriod = inPeriod.filter(play => minePlayersIn(play, mine).length > 0)
  const activeFilter: PlayFilter = filter === 'mine' && mine.length === 0 ? 'all' : filter
  const filtered = activeFilter === 'scoring' ? inPeriod.filter(play => play.scoring) : activeFilter === 'mine' ? mineInPeriod : inPeriod
  const shown = filtered.slice().reverse()
  const scoringCount = inPeriod.filter(play => play.scoring).length
  const filters: ReadonlyArray<readonly [PlayFilter, string]> = [
    ['all', `All ${inPeriod.length}`],
    ['scoring', `Scoring ${scoringCount}`],
    ...(mine.length > 0 ? [['mine', `Mine ${mineInPeriod.length}`] as const] : []),
  ]

  if (plays.length === 0) return null

  return (
    <section className="mt-5 border-t border-line-soft pt-4">
      <button
        type="button"
        onClick={() => setOpen(current => !current)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span role="heading" aria-level={2} className="text-sm font-semibold text-ink">Play-by-play</span>
        <span className="text-2xs text-faint">{fullGame ? 'Full game' : periodName(period)} · newest first</span>
        <svg
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
          className={`ml-auto h-4 w-4 shrink-0 text-faint transition-transform ${open ? 'rotate-180' : ''}`}
        >
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>

      {open && (
        <div className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="tablist" onKeyDown={tabKeys} aria-label="Quarter" className="flex gap-1 overflow-x-auto">
              {[...periods, FULL_GAME].map(item => {
                const selected = item === period
                return (
                  <Toggle look="pill" on={selected}
                    key={item}
                    {...tabProps(tabsId, String(item), selected)}
                    onClick={() => setChosenPeriod(item)}
                    className={selected ? 'bg-inverse text-on-inverse shadow-none' : 'bg-sunken-2'}
                  >
                    {tabLabel(item)}
                  </Toggle>
                )
              })}
            </div>
            <div role="group" aria-label="Which plays" className="inline-flex rounded-full bg-sunken-2 p-0.5">
              {filters.map(([id, label]) => {
                const selected = activeFilter === id
                return (
                  <Toggle look="tray" on={selected}
                    key={id}
                    onClick={() => setFilter(id)}
                    className="rounded-full px-2.5 py-1 text-xs font-semibold"
                  >
                    {label}
                  </Toggle>
                )
              })}
            </div>
          </div>

          {shown.length === 0 ? (
            <p {...tabPanelProps(tabsId, String(period))} className="px-1 py-6 text-center text-xs text-faint">
              {activeFilter === 'mine' ? `None of your players in a play ${fullGame ? 'this game' : 'this quarter'}.` : `No baskets ${fullGame ? 'this game' : 'this quarter'}.`}
            </p>
          ) : (
            <div key={`${period}-${activeFilter}`} {...tabPanelProps(tabsId, String(period))} tabIndex={0} className="mt-2 max-h-80 overflow-y-auto overscroll-contain rounded-lg border border-line-soft">
              <div aria-hidden="true" className="sticky top-0 z-10 flex items-center gap-2 border-b border-line-soft bg-overlay px-2 py-1 text-3xs font-semibold uppercase tracking-wide text-faint backdrop-blur">
                <span className="w-11 shrink-0 text-right">Time</span>
                <span className="min-w-0 flex-1">Play</span>
                <span className="w-8 shrink-0 text-center">{game.away.abbreviation}</span>
                <span className="w-8 shrink-0 text-center">{game.home.abbreviation}</span>
              </div>
              <ol>
                {shown.map(play => (
                  <PlayRow key={play.id} play={play} game={game} mineNames={minePlayersIn(play, mine).map(player => player.name)} showPeriod={fullGame} />
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
