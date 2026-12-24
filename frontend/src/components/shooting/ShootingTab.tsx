// The player page's Shooting tab (desktop). Three cards: the season (or the page's
// time frame) against his Baseline (with the luck test), where he shoots (chart
// and areas), and why his FG% moved plus threes by type. Last season is the
// comparison in every time frame. The board's Baseline choice is shared with
// Trends → Shooting · Season. The shot part appears once ESPN shots are stored.
import { useState } from 'react'
import { Link } from 'react-router'
import InfoTip from '../InfoTip'
import type { ShootingBreakdownResponse, ShotZoneKey } from '../../types/api'
import { RangeLegend } from './RangeStrip'
import ShotChart from './ShotChart'
import { BaselineSwitch, BreakdownTile, FgChangeSplit, QualitySummary, ThreesByType, ZoneList } from './ShootingParts'
import { fmtDay, headline } from './format'
import { PeriodContext, normalRangeTip, periodOf, qualityNote } from './period'
import { BOARD_LINK } from './useShootingTab'
import { ShootingTabGate, type ShootingContentProps, type ShootingTabProps } from './ShootingTabGate'
import { ShootingShareButton } from '../share/ShootingShareButton'
import { Card, Heading } from '../../ui'

const H3 = 'text-sm font-semibold text-ink-3 mb-2'

export function ShootingFootnote({ data, className }: { data: ShootingBreakdownResponse; className?: string }) {
  const p = periodOf(data)
  return (
    <p className={className}>
      {p.season ? 'Season so far' : `${p.title}${p.range && p.range !== p.title ? ` (${p.range})` : ''}`}, no forecast. Makes and attempts: our box scores
      {data.shots ? '; areas, shot types and shot difficulty: ESPN play-by-play' : ''}. Last season is the comparison. Through {fmtDay(data.as_of)}.
    </p>
  )
}

export function ShootingTabContent({ data, baselineSeasons, onBaselineChange, refreshing = false }: ShootingContentProps) {
  const [zone, setZone] = useState<ShotZoneKey | null>(null)
  const p = periodOf(data)
  const layer = data.shots
  const line = headline(layer)
  const note = qualityNote(data, p)
  return (
    <PeriodContext.Provider value={p}>
      <Card as="section" aria-labelledby="shooting-season-heading" className="mb-6 p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Heading id="shooting-season-heading">
            {p.title} vs his Baseline{' '}
            <span className="text-base font-normal text-muted">
              · {p.season ? data.season : p.range && p.range !== p.title ? p.range : data.season}, {data.games} {data.games === 1 ? 'game' : 'games'}
            </span>
          </Heading>
          <div className="flex items-center gap-3">
            <Link to={BOARD_LINK} className="text-sm text-link hover:underline">Compare on Trends →</Link>
            {data.games > 0 && <ShootingShareButton playerId={String(data.player_id)} data={data} baselineSeasons={baselineSeasons} refreshing={refreshing} />}
          </div>
        </div>
        {data.games === 0 ? (
          <p className="text-sm text-muted">No games {p.when}. Pick another time frame above.</p>
        ) : (
          <>
            {layer && (line || layer.quality[1]?.xefg != null) && (
              <div className="mb-5 flex flex-wrap items-stretch gap-3">
                {line && <div className="flex items-center pr-2 text-lg font-bold text-ink">{line}</div>}
                <QualitySummary layer={layer} />
              </div>
            )}
            {note && <p className="mb-4 text-xs text-muted">{note}</p>}
            <div className="mb-2"><BaselineSwitch value={baselineSeasons} onChange={onBaselineChange} /></div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-2">
              {data.stats.map(s => <BreakdownTile key={s.stat} line={s} baselineSeasons={baselineSeasons} />)}
            </div>
            <RangeLegend now={p.legend} tip={<InfoTip title="Baseline and normal range" body={normalRangeTip(p)} />} />
          </>
        )}
      </Card>

      {data.games === 0 ? null : layer ? (
        <>
          <Card as="section" aria-labelledby="shooting-where-heading" className="mb-6 p-4 sm:p-6">
            <Heading id="shooting-where-heading" className="mb-3">Where he shoots</Heading>
            {/* side by side from xl: below that the area list needs the card's full width */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-8 gap-y-6">
              <div className="mx-auto w-full max-w-xl xl:max-w-none">
                <Heading as="h3" size="small" className="font-semibold text-ink-3 mb-1">Shot chart, {p.key}</Heading>
                <ShotChart zones={layer.zones} points={layer.points} selected={zone} onSelect={setZone} />
              </div>
              <div>
                <Heading as="h3" size="small" className="font-semibold text-ink-3 mb-1">By area: last season vs {p.legend}</Heading>
                <ZoneList layer={layer} zone={zone} onPick={setZone} />
              </div>
            </div>
          </Card>

          <Card as="section" aria-label="Why his FG% moved, and threes by type" className="mb-6 p-4 sm:p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
              <FgChangeSplit layer={layer} headingClassName={H3} />
              <ThreesByType layer={layer} headingClassName="text-sm font-semibold text-ink-3 mb-1" />
            </div>
          </Card>
        </>
      ) : (
        <p className="mb-6 rounded-lg border border-dashed border-line-strong px-4 py-3 text-sm text-muted">
          The shot chart, areas and shot difficulty aren’t available for him yet.
        </p>
      )}

      <ShootingFootnote data={data} className="mb-6 text-2xs text-faint" />
    </PeriodContext.Provider>
  )
}

export default function ShootingTab(props: ShootingTabProps) {
  return (
    <ShootingTabGate {...props} emptyClassName="py-12 text-center text-sm text-faint" loadingClassName="py-10">
      {content => <ShootingTabContent {...content} />}
    </ShootingTabGate>
  )
}
