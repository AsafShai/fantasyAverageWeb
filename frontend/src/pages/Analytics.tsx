import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { useGetLeagueSummaryQuery } from '../store/api/fantasyApi'
import DataDateBadge from '../components/DataDateBadge'
import LiveBadge from '../components/live/LiveBadge'
import { useLiveQuery } from '../hooks/useLiveQuery'
import StandingsRace from './StandingsRace'
import ShootingStatsSection from '../components/ShootingStatsSection'
import { useMobileRedesign } from '../mobile/flag'
import { useUrlState, enumParam } from '../hooks/useUrlState'
import { AnalyticsMobile, type AnalyticsUrlTab } from '../mobile/pages/analytics/AnalyticsMobile'
import { Heading, Toggle, Card } from '../ui'

type AnalyticsTab = 'rankingsOverTime' | 'shootingStats'

const ANALYTICS_TABS: { key: AnalyticsTab; label: string }[] = [
  { key: 'rankingsOverTime', label: 'Rankings Over Time' },
  { key: 'shootingStats', label: 'Shooting Stats' },
]

// Phone layout only: the tab is in the URL (?tab=race|shots) so a view has
// its own link; desktop keeps today's in-page tab state.
const URL_TABS = ['race', 'shots'] as const
const ANALYTICS_URL_SCHEMA = { tab: enumParam<AnalyticsUrlTab>(URL_TABS, 'race') }

const Analytics = () => {
  const mobile = useMobileRedesign()
  const [searchParams] = useSearchParams()
  const [urlState, setUrlState] = useUrlState(ANALYTICS_URL_SCHEMA)
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('rankingsOverTime')
  const { data: summary } = useLiveQuery(useGetLeagueSummaryQuery, undefined)

  // The heatmap used to be a tab here; it is now a switch on the Standings page.
  if (searchParams.get('tab') === 'heat') return <Navigate to="/heatmap" replace />

  if (mobile) {
    return (
      <AnalyticsMobile
        tab={urlState.tab}
        onTab={(tab) => setUrlState({ tab })}
        dataDate={summary?.data_date}
        espnUpdatedAt={summary?.espn_updated_at}
        live={summary?.live}
        race={<StandingsRace />}
        shots={<ShootingStatsSection />}
      />
    )
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8">
      <div className="sticky top-14 z-10 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 bg-sunken pt-4 pb-3 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <Heading as="h1" size="page">League Analytics</Heading>
          {summary?.data_date
            ? <DataDateBadge dataDate={summary.data_date} />
            : <LiveBadge live={summary?.live} espnUpdatedAt={summary?.espn_updated_at} />}
        </div>
        {/* mobile: the tabs split the width (a long label wraps) instead of
            scrolling the last one off screen */}
        <div className="grid grid-cols-2 gap-2 sm:flex">
          {ANALYTICS_TABS.map(tab => (
            <Toggle
              on={activeTab === tab.key}
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-2 py-2 sm:px-4 rounded-md text-sm font-semibold leading-tight sm:whitespace-nowrap ${activeTab === tab.key ? '' : 'bg-track'}`}
            >
              {tab.label}
            </Toggle>
          ))}
        </div>
      </div>

      {activeTab === 'rankingsOverTime' && (
        <Card look="soft" className="p-6">
          <StandingsRace />
        </Card>
      )}

      {activeTab === 'shootingStats' && <ShootingStatsSection />}
    </div>
  )
}

export default Analytics
