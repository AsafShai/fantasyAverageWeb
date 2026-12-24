// The player page's Shooting tab on a phone: the desktop tab's pieces stacked in
// the redesign's Cards. Same data, same time frame, same shared Baseline choice.
import { useState } from 'react'
import { Link } from 'react-router'
import InfoTip from '../../components/InfoTip'
import { RangeLegend } from '../../components/shooting/RangeStrip'
import ShotChart from '../../components/shooting/ShotChart'
import { BreakdownTile, FgChangeSplit, QualitySummary, ThreesByType, ZoneList } from '../../components/shooting/ShootingParts'
import { ShootingFootnote } from '../../components/shooting/ShootingTab'
import { BOARD_LINK } from '../../components/shooting/useShootingTab'
import { ShootingTabGate, type ShootingContentProps, type ShootingTabProps } from '../../components/shooting/ShootingTabGate'
import { ShootingShareButton } from '../../components/share/ShootingShareButton'
import { headline } from '../../components/shooting/format'
import { PeriodContext, normalRangeTip, periodOf, qualityNote } from '../../components/shooting/period'
import type { ShotZoneKey } from '../../types/api'
import { BASELINE_OPTIONS } from '../../utils/trendsShared'
import { PhoneCard, FilterGroup, Segmented } from '../../ui'

const H3 = 'mr-pp-h3 mb-2'

export function ShootingTabMobileContent({ data, baselineSeasons, onBaselineChange, refreshing = false }: ShootingContentProps) {
  const [zone, setZone] = useState<ShotZoneKey | null>(null)
  const p = periodOf(data)
  const layer = data.shots
  const line = headline(layer)
  const note = qualityNote(data, p)
  const games = `${data.games}\u00a0${data.games === 1 ? 'game' : 'games'}`
  return (
    <PeriodContext.Provider value={p}>
      <PhoneCard title={`${p.title} vs his Baseline · ${games}`} aria-label={`${p.title} vs his Baseline`}
        action={<Link to={BOARD_LINK} className="mr-link whitespace-nowrap">Compare on Trends →</Link>}>
        {data.games === 0 ? (
          <p className="mr-meta m-0">No games {p.when}. Pick another time frame above.</p>
        ) : (
          <>
            <div className="flex justify-end"><ShootingShareButton playerId={String(data.player_id)} data={data} baselineSeasons={baselineSeasons} refreshing={refreshing} sheet /></div>
            {!p.season && p.range && p.range !== p.title && <p className="mr-meta m-0">{p.range}</p>}
            {line && <p className="m-0 text-[15px] font-bold">{line}</p>}
            {layer?.quality[1]?.xefg != null && <div className="mr-pp-tiles mr-c2"><QualitySummary layer={layer} chipClassName="mr-pp-tile" /></div>}
            {note && <p className="mr-meta m-0">{note}</p>}
            <FilterGroup label="Baseline">
              <Segmented size="sm" label="Baseline" value={String(baselineSeasons)} onChange={v => onBaselineChange(Number(v))}
                options={BASELINE_OPTIONS.map(([n, label]) => ({ value: String(n), label }))} />
            </FilterGroup>
            <div className="flex flex-col gap-1.5">
              {data.stats.map(s => <BreakdownTile key={s.stat} line={s} baselineSeasons={baselineSeasons} className="mr-pp-tile" />)}
            </div>
            <RangeLegend now={p.legend} tip={<InfoTip title="Baseline and normal range" body={normalRangeTip(p)} />} />
          </>
        )}
      </PhoneCard>

      {data.games === 0 ? null : layer ? (
        <>
          <PhoneCard title="Where he shoots" aria-label="Where he shoots">
            <div>
              <h3 className="mr-pp-h3">Shot chart, {p.key}</h3>
              <ShotChart zones={layer.zones} points={layer.points} selected={zone} onSelect={setZone} idPrefix="sq-m" />
            </div>
            <div>
              <h3 className="mr-pp-h3 mb-1">By area: last season vs {p.legend}</h3>
              <ZoneList layer={layer} zone={zone} onPick={setZone} />
            </div>
          </PhoneCard>
          <PhoneCard title="Why his FG% moved" aria-label="Why his FG% moved">
            <FgChangeSplit layer={layer} headingClassName={H3} />
            <ThreesByType layer={layer} headingClassName="mr-pp-h3 mb-1" />
          </PhoneCard>
        </>
      ) : (
        <p className="mr-meta">The shot chart, areas and shot difficulty aren’t available for him yet.</p>
      )}
      <ShootingFootnote data={data} className="mr-meta m-0" />
    </PeriodContext.Provider>
  )
}

export default function ShootingTabMobile(props: ShootingTabProps) {
  return (
    // .mr-pp spaces its children with a 12px gap; keep that inside this wrapper
    <ShootingTabGate {...props} emptyClassName="mr-meta mr-pp-empty" loadingClassName="mr-pp-loading" className="flex flex-col gap-3">
      {content => <ShootingTabMobileContent {...content} />}
    </ShootingTabGate>
  )
}
