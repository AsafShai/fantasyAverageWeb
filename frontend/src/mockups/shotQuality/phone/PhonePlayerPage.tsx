// Phone mockup: the player page's Stats tab in the mobile redesign (mobile/profile), with the
// Shooting Breakdown card under Fantasy Value. Same pieces as the desktop card (tiles, chart,
// area list with shot types), stacked in one column inside the redesign's Card. Sample data.
import { useState } from 'react'
import InfoTip from '../../../components/InfoTip'
import { useSectionOpen } from '../../../hooks/useSectionOpen'
import { Card, Chip, ChipRow, FilterGroup, Segmented } from '../../../mobile/ui'
import { PLAYER_TAB_OPTIONS } from '../../../pages/playerProfileTabs'
import '../../../mobile/profile/profile.css'
import { RangeLegend } from '../bits'
import ShotChart from '../ShotChart'
import { BreakdownTile, DropSplit, NORMAL_RANGE_TIP, QualitySummary, ThreesByType, ZoneList } from '../ShootingBreakdownCard'
import { BASELINE_CHOICES, NAW, NAW_QUALITY, NAW_TILES, SAMPLE_AS_OF, type ZoneKey } from '../sampleData'

const H3 = 'mr-pp-h3 mb-2'
const PERIODS = ['📅 Full Season', '🔥 Last 7 Days', '📊 Last 15 Days', '📈 Last 30 Days', '📆 Custom']

/** A card that stays as it is today, shown only by name. */
function Unchanged({ children }: { children: string }) {
  return <div className="mr-card items-center border border-dashed border-gray-300 dark:border-gray-600 text-center mr-meta">{children}</div>
}

function ShootingBreakdownPhone() {
  const [open, toggle] = useSectionOpen('mock-shooting-breakdown-phone')
  const [choice, setChoice] = useState('0')
  const [zone, setZone] = useState<ZoneKey | null>(null)
  return (
    <Card title="Shooting Breakdown · season" aria-label="Shooting Breakdown" fold={{ open, onToggle: toggle }}
      action={<span className="mr-link">Board →</span>}>
      <p className="m-0 text-[15px] font-bold">Same shots, fewer makes.</p>
      <div className="mr-pp-tiles mr-c2"><QualitySummary chipClassName="mr-pp-tile" /></div>

      <FilterGroup label="Baseline">
        <Segmented size="sm" label="Baseline" value={choice} onChange={setChoice}
          options={BASELINE_CHOICES.map((c, i) => ({ value: String(i), label: c }))} />
      </FilterGroup>
      <div className="flex flex-col gap-1.5">
        {NAW_TILES.map(t => <BreakdownTile key={t.stat} t={t} choice={Number(choice)} className="mr-pp-tile" />)}
      </div>
      <RangeLegend tip={<InfoTip title="Baseline and normal range" body={NORMAL_RANGE_TIP} />} />

      <DropSplit headingClassName={H3} />

      <div>
        <h3 className="mr-pp-h3">Where he shoots, {NAW_QUALITY.thisSeason}</h3>
        <ShotChart selected={zone} onSelect={setZone} />
      </div>
      <div>
        <h3 className="mr-pp-h3 mb-1">Shot diet vs last season</h3>
        <ZoneList zone={zone} onPick={setZone} />
      </div>

      <ThreesByType headingClassName="mr-pp-h3 mb-1" />

      <p className="mr-meta m-0">Season so far, no forecast. Shots: ESPN play-by-play; makes and attempts: our box scores. Sample data, {SAMPLE_AS_OF}.</p>
    </Card>
  )
}

export default function PhonePlayerPage() {
  return (
    <div className="mr-root mr-pp min-h-screen" style={{ paddingTop: 24, paddingBottom: 32 }}>
      <span className="mr-link mr-pp-back">← Back</span>
      <Card className="mr-pp-hero" aria-label="Player">
        <div className="mr-pp-photo"><span aria-hidden="true">🏀</span></div>
        <div className="mr-pp-who">
          <h1 className="mr-h1 mr-pp-name">{NAW.name}<span className="mr-pp-num"> #{NAW.jersey}</span></h1>
          <span className="mr-meta">{NAW.team} ({NAW.abbr}) · {NAW.position}</span>
          <span className="mr-pp-badge mr-pp-owner">Rostered by DORELIT</span>
        </div>
      </Card>
      <Segmented label="Player page section" options={PLAYER_TAB_OPTIONS} value="stats" onChange={() => {}} />
      <ChipRow label="Time frame">
        {PERIODS.map((p, i) => <Chip key={p} selected={i === 0}>{p}</Chip>)}
      </ChipRow>
      <Unchanged>Fantasy Value · Full Season, unchanged</Unchanged>
      <ShootingBreakdownPhone />
      <Unchanged>Stats · Past Seasons · Trends continue below, unchanged</Unchanged>
    </div>
  )
}
