// The player page's Shooting tab on a phone: the desktop tab's pieces stacked in
// the redesign's Cards. Same data, same shared Baseline choice.
import { useState } from 'react'
import { Link } from 'react-router'
import InfoTip from '../../components/InfoTip'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import { RangeLegend } from '../../components/shooting/RangeStrip'
import ShotChart from '../../components/shooting/ShotChart'
import { BreakdownTile, FgChangeSplit, NORMAL_RANGE_TIP, QualitySummary, ThreesByType, ZoneList } from '../../components/shooting/ShootingParts'
import { ShootingFootnote } from '../../components/shooting/ShootingTab'
import { BOARD_LINK, isNoGames, useShootingTab } from '../../components/shooting/useShootingTab'
import { headline } from '../../components/shooting/format'
import type { ShootingBreakdownResponse, ShotZoneKey } from '../../types/api'
import { BASELINE_OPTIONS } from '../../utils/trendsShared'
import { getErrorMessage } from '../../utils/errorMessage'
import { Card, FilterGroup, Segmented } from '../ui'

const H3 = 'mr-pp-h3 mb-2'

export function ShootingTabMobileContent({ data, baselineSeasons, onBaselineChange }: {
  data: ShootingBreakdownResponse
  baselineSeasons: number
  onBaselineChange: (n: number) => void
}) {
  const [zone, setZone] = useState<ShotZoneKey | null>(null)
  const layer = data.shots
  const line = headline(layer)
  return (
    <>
      <Card title={`This season vs his Baseline · ${data.games}\u00a0games`} aria-label="This season vs his Baseline"
        action={<Link to={BOARD_LINK} className="mr-link whitespace-nowrap">Compare on Trends →</Link>}>
        {line && <p className="m-0 text-[15px] font-bold">{line}</p>}
        {layer?.quality[1]?.xefg != null && <div className="mr-pp-tiles mr-c2"><QualitySummary layer={layer} chipClassName="mr-pp-tile" /></div>}
        <FilterGroup label="Baseline">
          <Segmented size="sm" label="Baseline" value={String(baselineSeasons)} onChange={v => onBaselineChange(Number(v))}
            options={BASELINE_OPTIONS.map(([n, label]) => ({ value: String(n), label }))} />
        </FilterGroup>
        <div className="flex flex-col gap-1.5">
          {data.stats.map(s => <BreakdownTile key={s.stat} line={s} baselineSeasons={baselineSeasons} className="mr-pp-tile" />)}
        </div>
        <RangeLegend tip={<InfoTip title="Baseline and normal range" body={NORMAL_RANGE_TIP} />} />
      </Card>

      {layer ? (
        <>
          <Card title="Where he shoots" aria-label="Where he shoots">
            <div>
              <h3 className="mr-pp-h3">Shot chart, {layer.seasons[1]}</h3>
              <ShotChart zones={layer.zones} points={layer.points} selected={zone} onSelect={setZone} idPrefix="sq-m" />
            </div>
            <div>
              <h3 className="mr-pp-h3 mb-1">By area: last season vs this season</h3>
              <ZoneList layer={layer} zone={zone} onPick={setZone} />
            </div>
          </Card>
          <Card title="Why his FG% moved" aria-label="Why his FG% moved">
            <FgChangeSplit layer={layer} headingClassName={H3} />
            <ThreesByType layer={layer} headingClassName="mr-pp-h3 mb-1" />
          </Card>
        </>
      ) : (
        <p className="mr-meta">The shot chart, areas and shot difficulty aren’t available for him yet.</p>
      )}
      <ShootingFootnote data={data} className="mr-meta m-0" />
    </>
  )
}

export default function ShootingTabMobile({ playerId }: { playerId: string }) {
  const { data, error, isLoading, choice, setChoice } = useShootingTab(playerId)
  if (isLoading) return <div className="mr-pp-loading"><LoadingSpinner /></div>
  if (isNoGames(error)) return <p className="mr-meta mr-pp-empty">No games this season yet.</p>
  if (error || !data) return <ErrorMessage message={getErrorMessage(error, 'Failed to load shooting')} />
  return <ShootingTabMobileContent data={data} baselineSeasons={choice} onBaselineChange={setChoice} />
}
