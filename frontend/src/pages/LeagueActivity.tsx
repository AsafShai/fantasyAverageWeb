import { useMemo } from 'react'
import { Link, useLocation } from 'react-router'
import { useLeagueActivity } from '../hooks/useLeagueActivity'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import { usePersistedState } from '../hooks/usePersistedState'
import { enumParam, intParam, stringParam, useUrlState, type UrlParam } from '../hooks/useUrlState'
import { orderCategories, type StatMode, type TradeOverrides } from '../utils/leagueActivity'
import { TRADE_DETAIL_ID } from '../utils/tradeLeaderboard'
import ActivityFeed from '../components/activity/ActivityFeed'
import MostTradedPlayers from '../components/activity/MostTradedPlayers'
import TradesTab from '../components/activity/TradesTab'
import TradeTree from '../components/activity/TradeTree'
import Pickups from '../components/activity/Pickups'
import PendingTradesTab from '../components/activity/PendingTradesTab'
import { useMobileRedesign } from '../mobile/flag'
import MobileActivity from '../mobile/activity/MobileActivity'
import MobileActivityFeed from '../mobile/activity/MobileActivityFeed'
import { Heading, tabKeys, tabProps, tabPanelProps } from '../ui'
import { WeightedMark } from '../components/WeightedMark'

const TABS = ['activity', 'trades', 'pending', 'tree', 'pickups'] as const
type Tab = (typeof TABS)[number]

const TRADE_VIEWS = ['history', 'most-traded'] as const
type TradeView = (typeof TRADE_VIEWS)[number]
const TRADE_VIEW_LABEL: Record<TradeView, string> = { history: 'Trade history', 'most-traded': 'Most traded' }

const TAB_LABEL: Record<Tab, string> = {
  activity: 'Activity',
  trades: 'Trades',
  pending: 'Pending trades',
  tree: 'Trade tree',
  pickups: 'Pickups',
}

// Phone widths fit all the tabs only with short labels.
const TAB_SHORT: Record<Tab, string> = {
  activity: 'Activity',
  trades: 'Trades',
  pending: 'Pending',
  tree: 'Tree',
  pickups: 'Pickups',
}

// The Pickups tab took the place of "Released players"; old links still open it.
const tabParam: UrlParam<Tab> = {
  ...enumParam(TABS, 'activity'),
  parse: raw => TABS.find(t => t === (raw === 'released' ? 'pickups' : raw)),
}

const URL_SCHEMA = {
  tab: tabParam,
  view: enumParam(TRADE_VIEWS, 'history'),
  trade: stringParam(''),
  team: intParam(0),
}

/** The tabs that show what a player was worth: a rank or a Z. */
const VALUED_TABS: ReadonlySet<Tab> = new Set(['trades', 'tree', 'pickups'])

export default function LeagueActivity() {
  const { data, isLoading, error } = useLeagueActivity()
  const [url, setUrl] = useUrlState(URL_SCHEMA)
  const { search } = useLocation()
  const [mode, setMode] = usePersistedState<StatMode>('activity.statMode', 'totals')
  // Players the viewer left out of (or pulled into) a trade's comparison.
  // Kept in this browser only; nobody else sees them.
  const [overrides, setOverrides] = usePersistedState<TradeOverrides>('activity.tradeOverrides', {})
  const categories = useMemo(() => orderCategories(data?.categories ?? []), [data?.categories])
  const pendingCount = data?.pending_trades?.length ?? 0

  const selectTrade = (id: string) => setUrl({ tab: 'trades', view: 'history', trade: id })
  const tradeViewLink = (view: TradeView, tradeId?: string) => {
    const params = new URLSearchParams(search)
    params.set('tab', 'trades')
    if (view === 'history') params.delete('view')
    else params.set('view', view)
    if (tradeId) params.set('trade', tradeId)
    return { search: `?${params}`, hash: tradeId ? `#${TRADE_DETAIL_ID}` : '' }
  }
  const openTree = (tradeId: string, teamId: number) => setUrl({ tab: 'tree', trade: tradeId, team: teamId })
  const mobileRedesign = useMobileRedesign()
  // Pickups is a named region already.
  const ownRegion = url.tab === 'pickups'

  const panel = isLoading ? (
    <LoadingSpinner />
  ) : error || !data ? (
    <ErrorMessage message={getErrorMessage(error, 'Failed to load league activity')} />
  ) : (
    <div
      className="min-w-0 space-y-3"
      role={!mobileRedesign ? 'tabpanel' : ownRegion ? undefined : 'region'}
      aria-labelledby={mobileRedesign ? undefined : `activity-tab-${url.tab}`}
      aria-label={mobileRedesign && !ownRegion ? TAB_LABEL[url.tab] : undefined}
    >
      {url.tab === 'activity' && (mobileRedesign ? <MobileActivityFeed activity={data} /> : <ActivityFeed activity={data} />)}
      {url.tab === 'trades' && (
        <>
          <nav aria-label="Trades views" className="inline-flex max-w-full items-center gap-1 rounded-lg border border-line-card bg-tray p-1">
            {TRADE_VIEWS.map(view => (
              <Link key={view} to={tradeViewLink(view)} aria-current={url.view === view ? 'page' : undefined}
                className={`flex min-h-9 items-center rounded-md px-3 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-link ${
                  url.view === view
                    ? 'bg-surface text-link-strong shadow-sm'
                    : 'text-ink-4 hover:text-ink'
                }`}
              >
                {TRADE_VIEW_LABEL[view]}
              </Link>
            ))}
          </nav>
          {url.view === 'most-traded' ? (
            <MostTradedPlayers activity={data} tradeLink={id => tradeViewLink('history', id)} />
          ) : (
            <TradesTab
              activity={data}
              categories={categories}
              selectedId={url.trade || null}
              onSelect={selectTrade}
              onOpenTree={openTree}
              mode={mode}
              onModeChange={setMode}
              overrides={overrides}
              onOverridesChange={setOverrides}
            />
          )}
        </>
      )}
      {url.tab === 'pending' && <PendingTradesTab activity={data} />}
      {url.tab === 'tree' && (
        <TradeTree
          activity={data}
          tradeId={url.trade || null}
          teamId={url.team || null}
          onChange={(trade, team) => setUrl({ trade, team })}
          onSelectTrade={selectTrade}
        />
      )}
      {url.tab === 'pickups' && <Pickups activity={data} categories={categories} />}
    </div>
  )

  const mark = VALUED_TABS.has(url.tab) && <WeightedMark />

  if (mobileRedesign) {
    return (
      <MobileActivity
        tabs={TABS}
        labels={TAB_LABEL}
        tab={url.tab}
        onTabChange={(t) => setUrl({ tab: t })}
        pendingTab="pending"
        pendingCount={pendingCount}
        mark={mark}
      >
        {panel}
      </MobileActivity>
    )
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 sm:px-6 lg:px-8">
      <div>
        <div className="flex items-center gap-2.5">
          <Heading as="h1" className="sm:text-2xl">League Activity</Heading>
          {mark}
        </div>
        <p className="mt-1 max-w-prose text-sm text-ink-4">
          Follow roster moves, pending trades, and how completed deals worked out.
        </p>
      </div>

      <div role="tablist" onKeyDown={tabKeys} aria-label="League activity views" className="-mx-4 flex gap-0.5 overflow-x-auto sm:gap-1 border-b border-line px-4 sm:mx-0 sm:px-0">
        {TABS.map(t => (
          <button
            key={t}
            type="button"
            {...tabProps('activity', t, url.tab === t)}
            aria-label={t === 'pending' && pendingCount > 0 ? `${TAB_LABEL[t]} (${pendingCount})` : TAB_LABEL[t]}
            onClick={() => setUrl({ tab: t })}
            className={`-mb-px shrink-0 border-b-2 px-2 py-2.5 sm:px-3 text-sm font-medium whitespace-nowrap ${
              url.tab === t
                ? 'border-link text-link-strong'
                : 'border-transparent text-ink-4 hover:text-ink'
            }`}
          >
            <span className="sm:hidden">{TAB_SHORT[t]}</span>
            <span className="hidden sm:inline">{TAB_LABEL[t]}</span>
            {t === 'pending' && pendingCount > 0 && (
              <span aria-hidden="true" className="ml-1.5 rounded-full bg-chip-amber px-1.5 py-0.5 text-2xs font-semibold text-on-chip-amber tabular-nums">
                {pendingCount}
              </span>
            )}
          </button>
        ))}
      </div>

      <div {...tabPanelProps('activity', url.tab)}>{panel}</div>
    </div>
  )
}
