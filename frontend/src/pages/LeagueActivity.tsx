import { useMemo } from 'react'
import { Link, useLocation } from 'react-router'
import { useGetLeagueActivityQuery } from '../store/api/fantasyApi'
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

export default function LeagueActivity() {
  const { data, isLoading, error } = useGetLeagueActivityQuery()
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

  const panel = isLoading ? (
    <LoadingSpinner />
  ) : error || !data ? (
    <ErrorMessage message={getErrorMessage(error, 'Failed to load league activity')} />
  ) : (
    <div
      className="min-w-0 space-y-3"
      role={mobileRedesign ? 'region' : 'tabpanel'}
      aria-labelledby={mobileRedesign ? undefined : `activity-tab-${url.tab}`}
      aria-label={mobileRedesign ? TAB_LABEL[url.tab] : undefined}
    >
      {url.tab === 'activity' && (mobileRedesign ? <MobileActivityFeed activity={data} /> : <ActivityFeed activity={data} />)}
      {url.tab === 'trades' && (
        <>
          <nav aria-label="Trades views" className="inline-flex max-w-full items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-900">
            {TRADE_VIEWS.map(view => (
              <Link key={view} to={tradeViewLink(view)} aria-current={url.view === view ? 'page' : undefined}
                className={`flex min-h-9 items-center rounded-md px-3 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400 ${
                  url.view === view
                    ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-700 dark:text-blue-200'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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

  if (mobileRedesign) {
    return (
      <MobileActivity
        tabs={TABS}
        labels={TAB_LABEL}
        tab={url.tab}
        onTabChange={(t) => setUrl({ tab: t })}
        pendingTab="pending"
        pendingCount={pendingCount}
      >
        {panel}
      </MobileActivity>
    )
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-xl font-bold text-gray-900 sm:text-2xl dark:text-gray-50">League Activity</h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-300">
          Follow roster moves, pending trades, and how completed deals worked out.
        </p>
      </div>

      <div role="tablist" aria-label="League activity views" className="-mx-4 flex gap-0.5 overflow-x-auto sm:gap-1 border-b border-gray-200 px-4 sm:mx-0 sm:px-0 dark:border-gray-700">
        {TABS.map(t => (
          <button
            key={t}
            role="tab"
            type="button"
            id={`activity-tab-${t}`}
            aria-selected={url.tab === t}
            aria-label={t === 'pending' && pendingCount > 0 ? `${TAB_LABEL[t]} (${pendingCount})` : TAB_LABEL[t]}
            onClick={() => setUrl({ tab: t })}
            className={`-mb-px shrink-0 border-b-2 px-2 py-2.5 sm:px-3 text-sm font-medium whitespace-nowrap ${
              url.tab === t
                ? 'border-blue-600 text-blue-700 dark:border-blue-400 dark:text-blue-300'
                : 'border-transparent text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-gray-100'
            }`}
          >
            <span className="sm:hidden">{TAB_SHORT[t]}</span>
            <span className="hidden sm:inline">{TAB_LABEL[t]}</span>
            {t === 'pending' && pendingCount > 0 && (
              <span aria-hidden="true" className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 tabular-nums dark:bg-amber-950 dark:text-amber-300">
                {pendingCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {panel}
    </div>
  )
}
