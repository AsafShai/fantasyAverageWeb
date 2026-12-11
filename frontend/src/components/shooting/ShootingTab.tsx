// The player page's Shooting tab (desktop). Three cards: the season (or the page's
// time frame) against his Baseline (with the luck test), where he shoots (chart
// and areas), and why his FG% moved plus threes by type. Last season is the
// comparison in every time frame. The board's Baseline choice is shared with
// Trends → Shooting · Season. The shot part appears once ESPN shots are stored.
import { useState } from 'react'
import { Link } from 'react-router'
import InfoTip from '../InfoTip'
import LoadingSpinner from '../LoadingSpinner'
import ErrorMessage from '../ErrorMessage'
import { getErrorMessage } from '../../utils/errorMessage'
import type { CustomDateRange, ShootingBreakdownResponse, ShotZoneKey, TimePeriod } from '../../types/api'
import { RangeLegend } from './RangeStrip'
import ShotChart from './ShotChart'
import { BaselineSwitch, BreakdownTile, FgChangeSplit, QualitySummary, ThreesByType, ZoneList } from './ShootingParts'
import { fmtDay, headline } from './format'
import { PeriodContext, normalRangeTip, periodOf, qualityNote } from './period'
import { BOARD_LINK, isNoGames, useShootingTab } from './useShootingTab'
import { ShootingShareButton } from '../share/ShootingShareButton'

const CARD = 'mb-6 bg-white dark:bg-gray-900 rounded-lg shadow border border-gray-200 dark:border-gray-700 p-4 sm:p-6'
const H2 = 'text-xl font-bold text-gray-900 dark:text-gray-100'
const H3 = 'text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2'

export function ShootingFootnote({ data, className }: { data: ShootingBreakdownResponse; className?: string }) {
  const p = periodOf(data)
  return (
    <p className={className}>
      {p.season ? 'Season so far' : `${p.title}${p.range && p.range !== p.title ? ` (${p.range})` : ''}`}, no forecast. Makes and attempts: our box scores
      {data.shots ? '; areas, shot types and shot difficulty: ESPN play-by-play' : ''}. Last season is the comparison. Through {fmtDay(data.as_of)}.
    </p>
  )
}

export function ShootingTabContent({ data, baselineSeasons, onBaselineChange, refreshing = false }: {
  data: ShootingBreakdownResponse
  baselineSeasons: number
  onBaselineChange: (n: number) => void
  /** a new time frame is loading: what shows is the previous one, so it can't be shared yet */
  refreshing?: boolean
}) {
  const [zone, setZone] = useState<ShotZoneKey | null>(null)
  const p = periodOf(data)
  const layer = data.shots
  const line = headline(layer)
  const note = qualityNote(data, p)
  return (
    <PeriodContext.Provider value={p}>
      <section aria-labelledby="shooting-season-heading" className={CARD}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 id="shooting-season-heading" className={H2}>
            {p.title} vs his Baseline{' '}
            <span className="text-base font-normal text-gray-500 dark:text-gray-400">
              · {p.season ? data.season : p.range && p.range !== p.title ? p.range : data.season}, {data.games} {data.games === 1 ? 'game' : 'games'}
            </span>
          </h2>
          <div className="flex items-center gap-3">
            <Link to={BOARD_LINK} className="text-sm text-blue-600 dark:text-blue-400 hover:underline">Compare on Trends →</Link>
            {data.games > 0 && <ShootingShareButton playerId={String(data.player_id)} data={data} baselineSeasons={baselineSeasons} refreshing={refreshing} />}
          </div>
        </div>
        {data.games === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">No games {p.when}. Pick another time frame above.</p>
        ) : (
          <>
            {layer && (line || layer.quality[1]?.xefg != null) && (
              <div className="mb-5 flex flex-wrap items-stretch gap-3">
                {line && <div className="flex items-center pr-2 text-lg font-bold text-gray-900 dark:text-gray-100">{line}</div>}
                <QualitySummary layer={layer} />
              </div>
            )}
            {note && <p className="mb-4 text-xs text-gray-500 dark:text-gray-400">{note}</p>}
            <div className="mb-2"><BaselineSwitch value={baselineSeasons} onChange={onBaselineChange} /></div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-2">
              {data.stats.map(s => <BreakdownTile key={s.stat} line={s} baselineSeasons={baselineSeasons} />)}
            </div>
            <RangeLegend now={p.legend} tip={<InfoTip title="Baseline and normal range" body={normalRangeTip(p)} />} />
          </>
        )}
      </section>

      {data.games === 0 ? null : layer ? (
        <>
          <section aria-labelledby="shooting-where-heading" className={CARD}>
            <h2 id="shooting-where-heading" className={`${H2} mb-3`}>Where he shoots</h2>
            {/* side by side from xl: below that the area list needs the card's full width */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-8 gap-y-6">
              <div className="mx-auto w-full max-w-xl xl:max-w-none">
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-1">Shot chart, {p.key}</h3>
                <ShotChart zones={layer.zones} points={layer.points} selected={zone} onSelect={setZone} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-1">By area: last season vs {p.legend}</h3>
                <ZoneList layer={layer} zone={zone} onPick={setZone} />
              </div>
            </div>
          </section>

          <section aria-label="Why his FG% moved, and threes by type" className={CARD}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
              <FgChangeSplit layer={layer} headingClassName={H3} />
              <ThreesByType layer={layer} headingClassName="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-1" />
            </div>
          </section>
        </>
      ) : (
        <p className="mb-6 rounded-lg border border-dashed border-gray-300 dark:border-gray-600 px-4 py-3 text-sm text-gray-500 dark:text-gray-400">
          The shot chart, areas and shot difficulty aren’t available for him yet.
        </p>
      )}

      <ShootingFootnote data={data} className="mb-6 text-[11px] text-gray-400 dark:text-gray-500" />
    </PeriodContext.Provider>
  )
}

export default function ShootingTab({ playerId, timePeriod = 'season', customRange = null }: {
  playerId: string
  timePeriod?: TimePeriod
  customRange?: CustomDateRange | null
}) {
  const { data, error, isLoading, isFetching, choice, setChoice } = useShootingTab(playerId, timePeriod, customRange)
  if (timePeriod === 'custom' && !customRange) return <p className="py-12 text-center text-sm text-gray-400">Pick the dates above.</p>
  if (isLoading) return <div className="py-10"><LoadingSpinner /></div>
  if (isNoGames(error)) return <p className="py-12 text-center text-sm text-gray-400">No games this season yet.</p>
  if (error || !data) return <ErrorMessage message={getErrorMessage(error, 'Failed to load shooting')} />
  return (
    <div className={isFetching ? 'opacity-60 transition-opacity' : undefined} aria-busy={isFetching}>
      <ShootingTabContent data={data} baselineSeasons={choice} onBaselineChange={setChoice} refreshing={isFetching} />
    </div>
  )
}
