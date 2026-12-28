import type { ReactNode } from 'react'
import DataDateBadge from '../../../components/DataDateBadge'
import type { LiveBlock } from '../../../types/api'
import { averagesNote } from '../../../utils/live'
import { LiveBadgeMobile } from '../../../ui/LiveBadgeMobile'
import { PhoneCard, Segmented } from '../../../ui'
import './analytics.css'

export type AnalyticsUrlTab = 'race' | 'shots'

const ANALYTICS_TAB_OPTIONS: { value: AnalyticsUrlTab; label: string }[] = [
  { value: 'race', label: 'Rankings Over Time' },
  { value: 'shots', label: 'Shooting Stats' },
]

export interface AnalyticsMobileProps {
  tab: AnalyticsUrlTab
  onTab: (tab: AnalyticsUrlTab) => void
  dataDate?: string | null
  espnUpdatedAt?: string | null
  live?: LiveBlock | null

  /** Rankings Over Time and Shooting Stats (their phone layouts live in those components). */
  race: ReactNode
  shots: ReactNode
}

/** League Analytics on a phone: its tabs as a segmented control (?tab=race|shots). */
export function AnalyticsMobile(p: AnalyticsMobileProps) {
  return (
    <div className="mr-root mr-an">
      <div className="mr-an-title">
        <h1 className="mr-h1">League Analytics</h1>
        {p.dataDate ? <DataDateBadge dataDate={p.dataDate} /> : <LiveBadgeMobile live={p.live} espnUpdatedAt={p.espnUpdatedAt} note={averagesNote(p.live, 'averages', true)} />}
      </div>

      <Segmented label="League Analytics section" className="mr-an-tabs" options={ANALYTICS_TAB_OPTIONS} value={p.tab} onChange={p.onTab} />

      {p.tab === 'race' && <PhoneCard className="mr-an-card">{p.race}</PhoneCard>}
      {p.tab === 'shots' && p.shots}
    </div>
  )
}
