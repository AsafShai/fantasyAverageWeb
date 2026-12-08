// The player page's Shooting tab (desktop). Three cards: this season against his
// Baseline (with the luck test), where he shoots (chart and areas), and why his
// FG% moved plus threes by type. The board's Baseline choice is shared with
// Trends → Shooting · Season. The shot part appears once ESPN shots are stored.
import { useState } from 'react'
import { Link } from 'react-router'
import InfoTip from '../InfoTip'
import LoadingSpinner from '../LoadingSpinner'
import ErrorMessage from '../ErrorMessage'
import { getErrorMessage } from '../../utils/errorMessage'
import type { ShootingBreakdownResponse, ShotZoneKey } from '../../types/api'
import { RangeLegend } from './RangeStrip'
import ShotChart from './ShotChart'
import { BaselineSwitch, BreakdownTile, FgChangeSplit, NORMAL_RANGE_TIP, QualitySummary, ThreesByType, ZoneList } from './ShootingParts'
import { fmtDay, headline } from './format'
import { BOARD_LINK, isNoGames, useShootingTab } from './useShootingTab'

const CARD = 'mb-6 bg-white dark:bg-gray-900 rounded-lg shadow border border-gray-200 dark:border-gray-700 p-4 sm:p-6'
const H2 = 'text-xl font-bold text-gray-900 dark:text-gray-100'
const H3 = 'text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2'

export function ShootingFootnote({ data, className }: { data: ShootingBreakdownResponse; className?: string }) {
  return (
    <p className={className}>
      Season so far, no forecast. Makes and attempts: our box scores{data.shots ? '; areas, shot types and shot difficulty: ESPN play-by-play' : ''}. Through {fmtDay(data.as_of)}.
    </p>
  )
}

export function ShootingTabContent({ data, baselineSeasons, onBaselineChange }: {
  data: ShootingBreakdownResponse
  baselineSeasons: number
  onBaselineChange: (n: number) => void
}) {
  const [zone, setZone] = useState<ShotZoneKey | null>(null)
  const layer = data.shots
  const line = headline(layer)
  return (
    <>
      <section aria-labelledby="shooting-season-heading" className={CARD}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 id="shooting-season-heading" className={H2}>
            This season vs his Baseline <span className="text-base font-normal text-gray-500 dark:text-gray-400">· {data.season}, {data.games} games</span>
          </h2>
          <Link to={BOARD_LINK} className="text-sm text-blue-600 dark:text-blue-400 hover:underline">Compare on Trends →</Link>
        </div>
        {layer && (line || layer.quality[1]?.xefg != null) && (
          <div className="mb-5 flex flex-wrap items-stretch gap-3">
            {line && <div className="flex items-center pr-2 text-lg font-bold text-gray-900 dark:text-gray-100">{line}</div>}
            <QualitySummary layer={layer} />
          </div>
        )}
        <div className="mb-2"><BaselineSwitch value={baselineSeasons} onChange={onBaselineChange} /></div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-2">
          {data.stats.map(s => <BreakdownTile key={s.stat} line={s} baselineSeasons={baselineSeasons} />)}
        </div>
        <RangeLegend tip={<InfoTip title="Baseline and normal range" body={NORMAL_RANGE_TIP} />} />
      </section>

      {layer ? (
        <>
          <section aria-labelledby="shooting-where-heading" className={CARD}>
            <h2 id="shooting-where-heading" className={`${H2} mb-3`}>Where he shoots</h2>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-6">
              <div>
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-1">Shot chart, {layer.seasons[1]}</h3>
                <ShotChart zones={layer.zones} points={layer.points} selected={zone} onSelect={setZone} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-1">By area: last season vs this season</h3>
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
    </>
  )
}

export default function ShootingTab({ playerId }: { playerId: string }) {
  const { data, error, isLoading, choice, setChoice } = useShootingTab(playerId)
  if (isLoading) return <div className="py-10"><LoadingSpinner /></div>
  if (isNoGames(error)) return <p className="py-12 text-center text-sm text-gray-400">No games this season yet.</p>
  if (error || !data) return <ErrorMessage message={getErrorMessage(error, 'Failed to load shooting')} />
  return <ShootingTabContent data={data} baselineSeasons={choice} onBaselineChange={setChoice} />
}
