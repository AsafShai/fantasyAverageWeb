import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import type { Player, TimePeriod } from '../../types/api'
import { usePersistedState } from '../../hooks/usePersistedState'
import { useMyTeam } from '../../context/MyTeamContext'
import { useMobileRedesign } from '../../mobile/flag'
import { DEFAULT_CATEGORIES, type RankingCategory } from '../../utils/playerRankings'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import { ShareCardButton } from '../../components/share/ShareCardButton'
import { TradeShareCard } from '../../components/share/TradeShareCard'
import { MultiTeamShareCard } from '../../components/share/MultiTeamShareCard'
import { formatAsOf } from '../../components/share/shareCardFormat'
import { tradeShareRows } from '../Trade/utils/tradeShare'
import { EMPTY_DEAL, FA, activeMoves, addTeam, faShown, dealFromStart, faInDeal, sanitizeDeal, type Deal, type DealStart, type LaneId } from './dealModel'
import type { ImpactMode, TeamCounts } from './analysis'
import { TradeMergeCtx, type CompareView, type Lens, type TradeMergeContext } from './context'
import { useTradeMergeData } from './useTradeMergeData'
import { DesktopWeights, PhoneWeights } from './shared'
import { PERIODS } from './helpers'
import { DesktopBoard } from './DesktopBoard'
import { PhoneBoard } from './PhoneBoard'
import { AnalysisTabs } from './AnalysisTabs'
import { decodeDealUrl, dealShareUrl } from './dealUrl'
import { buildMergeLedgers, pickupDropSummary, shareDealTitle } from './shareDeal'
import { radioKeys, radioProps } from '../../ui'
import '../../mobile/mobile.css'
import './tradeMerge.css'

const EVEN_WEIGHTS = Object.fromEntries(DEFAULT_CATEGORIES.map(cat => [cat, 1])) as Record<RankingCategory, number>
const LENSES: Lens[] = ['players', 'compare', 'roster']
const PERIOD_VALUES = PERIODS.map(p => p.value)

/**
 * The Trade Analyzer, one page for any deal: two teams, three or more, and
 * free-agent pick-ups and drops. A generic tool: no "my team" side, and it
 * starts empty. Replaces the old Trade Analyzer and Trade Roster Effect pages
 * behind FF_TRADE_MERGE.
 */
export function TradeMergePage() {
  const phone = useMobileRedesign()
  const [searchParams, setSearchParams] = useSearchParams()
  const fromUrl = useMemo(() => decodeDealUrl(searchParams), [searchParams])
  const [savedPeriod, setTimePeriod] = usePersistedState<TimePeriod>('tradeMerge.period', 'season')
  const timePeriod = fromUrl?.period ?? (PERIOD_VALUES.includes(savedPeriod) ? savedPeriod : 'season')
  const [weights, setWeights] = usePersistedState<Record<RankingCategory, number>>('tradeMerge.weights', EVEN_WEIGHTS)
  const activeWeights = fromUrl?.weights ?? weights
  const [storedDeal, setStoredDeal] = usePersistedState<Deal>('tradeMerge.deal', EMPTY_DEAL)
  const deal = useMemo(() => sanitizeDeal(fromUrl?.deal ?? storedDeal), [fromUrl, storedDeal])
  const [counts, setCounts] = usePersistedState<Record<string, TeamCounts>>('tradeMerge.counts', {})
  const [savedLens, setLens] = usePersistedState<Lens>('tradeMerge.lens', 'players')
  const lens = LENSES.includes(savedLens) ? savedLens : 'players'
  const [mode, setMode] = usePersistedState<ImpactMode>('tradeMerge.mode', 'average')
  const [focus, setFocus] = useState<number | null>(null)
  const [compareView, setCompareView] = useState<CompareView>('averages')
  const [compareContext, setCompareContext] = useState(false)
  const [whoOpen, setWhoOpen] = useState(false)

  // A deal handed over by another page ("Preview in Trade Analyzer", the player sheet) replaces what was here, once.
  const location = useLocation()
  const navigate = useNavigate()
  const [start] = useState(() => (location.state as { tradePreset?: DealStart } | null)?.tradePreset ?? null)
  useEffect(() => {
    if (!start) return
    setStoredDeal(dealFromStart(start))
    setCounts({})
    navigate(`${location.pathname}`, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start])

  // A copied link restores the deal, period and weights once, then lives in storage.
  useEffect(() => {
    if (!fromUrl) return
    setStoredDeal(fromUrl.deal)
    setTimePeriod(fromUrl.period)
    setWeights(fromUrl.weights)
    setSearchParams({}, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // My team is the first team by default: an empty deal starts with it when the page opens, and after Clear.
  const { myTeamId } = useMyTeam()
  const seeded = useRef(false)
  const startDeal = useCallback(() => (myTeamId != null ? addTeam(EMPTY_DEAL, myTeamId) : EMPTY_DEAL), [myTeamId])
  useEffect(() => {
    if (seeded.current || myTeamId == null) return
    seeded.current = true
    if (start || fromUrl) return
    setStoredDeal(d => (!d.teams.length && !faShown(d) && !d.moves.length ? addTeam(EMPTY_DEAL, myTeamId) : d))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myTeamId])

  // Lets the site nav and the pinned toolbar stick (see tradeMerge.css).
  useEffect(() => {
    document.documentElement.classList.add('tm-sticky-ok')
    return () => document.documentElement.classList.remove('tm-sticky-ok')
  }, [])

  const data = useTradeMergeData(timePeriod, null, activeWeights)
  const setDeal = useCallback((update: (d: Deal) => Deal) => setStoredDeal(d => update(sanitizeDeal(d))), [setStoredDeal])
  const clear = useCallback(() => { setStoredDeal(startDeal()); setCounts({}); setFocus(null); setWhoOpen(false) }, [setStoredDeal, setCounts, startDeal])
  const periodLabel = PERIODS.find(p => p.value === timePeriod)?.label ?? 'Season'

  const ctx: TradeMergeContext = useMemo(() => ({
    data,
    phone,
    deal,
    setDeal,
    timePeriod,
    setTimePeriod,
    customRange: null,
    periodLabel,
    weights: activeWeights,
    setWeights,
    counts,
    setCounts,
    lens,
    setLens,
    focus,
    setFocus,
    mode,
    setMode,
    compareView,
    setCompareView,
    compareContext,
    setCompareContext,
    whoOpen,
    setWhoOpen,
    laneName: (id: LaneId, asDestination = false) => (id === FA ? (asDestination ? 'Waivers' : 'Free agents') : data.teamName(id)),
    playerOf: (key: string) => data.scoredByKey.get(key)?.player ?? data.playersByKey.get(key),
    scoredOf: (key: string) => data.scoredByKey.get(key),
    clear,
  }), [data, phone, deal, setDeal, timePeriod, setTimePeriod, periodLabel, activeWeights, setWeights, counts, setCounts, lens, setLens, focus, mode, setMode, compareView, compareContext, whoOpen, clear])

  if (data.isLoading) return <LoadingSpinner />
  if (data.error != null) return <ErrorMessage message="Could not load the players." />

  const share = <DealShare ctx={ctx} />
  if (phone) {
    const toolbar = (
      <div className="tm-ptools">
        <div className="mr-chips" role="group" aria-label="Period">
          {PERIODS.map(p => (
            <button key={p.value} type="button" className="mr-chip" aria-pressed={timePeriod === p.value} aria-label={p.value === 'season' ? 'Full season' : p.long} onClick={() => setTimePeriod(p.value)}>
              {p.short}
            </button>
          ))}
        </div>
        <PhoneWeights />
      </div>
    )
    return (
      <TradeMergeCtx.Provider value={ctx}>
        <div className="mr-root">
          <PhoneBoard toolbar={toolbar} analysis={<AnalysisTabs />} share={share} />
        </div>
      </TradeMergeCtx.Provider>
    )
  }

  return (
    <TradeMergeCtx.Provider value={ctx}>
      <div className="tm-dk">
        <div className="tm-wrap">
          <header className="tm-head">
            <h1 className="tm-title">Trade Analyzer</h1>
            <p className="tm-subtitle">Build any deal: two teams, three or more, or a free-agent pick-up. See which categories each roster wins and loses.</p>
          </header>
          <div className="tm-tools">
            <div className="tm-tl">
              <div className="tm-seg" role="radiogroup" aria-label="Period" onKeyDown={radioKeys}>
                {PERIODS.map(p => (
                  <button key={p.value} type="button" {...radioProps(timePeriod === p.value)} className="tm-segb" onClick={() => setTimePeriod(p.value)}>{p.label}</button>
                ))}
              </div>
              <DesktopWeights />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {share}
              <button type="button" className="tm-btn" aria-label="Clear the deal" onClick={clear}>Clear</button>
            </div>
          </div>
          <DesktopBoard analysis={<AnalysisTabs />} />
        </div>
      </div>
    </TradeMergeCtx.Provider>
  )
}

/** Share builds the card on demand: two teams as today's trade card, anything bigger as the multi-team card. */
function DealShare({ ctx }: { ctx: TradeMergeContext }) {
  const { data, deal, laneName, playerOf, periodLabel, weights, timePeriod } = ctx
  const moves = activeMoves(deal)
  const copyUrl = dealShareUrl(window.location.origin, '/trade', { deal, period: timePeriod, weights })
  if (!moves.length) return null
  const toPlayers = (keys: string[]) => keys.flatMap(k => { const p = playerOf(k); return p ? [p] : [] })
  const sendsOf = (id: LaneId) => toPlayers(moves.filter(m => m.from === id).map(m => m.key))
  const two = deal.teams.length === 2 && !faInDeal(deal)
  const subtitle = (adjusted: boolean) => `${periodLabel} · per game, averaged per player · as of ${formatAsOf()}${adjusted ? ' · your weights' : ''}`
  const title = shareDealTitle(deal, id => laneName(id))
  const sharePlayers = (players: Player[], adjusted: boolean) => players.map(p => ({
    name: p.player_name,
    playerId: p.player_id,
    value: (adjusted ? data.playerValue : data.equalPlayerValue)(p),
  }))
  const extra = pickupDropSummary(deal, playerOf, data.teamName)
  return (
    <ShareCardButton
      title="Trade Analysis"
      sheet={ctx.phone}
      adjustedWeightsOption={data.weightsAdjusted}
      copyLinkUrl={copyUrl}
      contentKey={`${periodLabel}|${JSON.stringify(moves)}|${JSON.stringify(weights)}`}
      renderCard={({ dark, adjustedWeights }) => {
        if (two) {
          const [a, b] = deal.teams
          return (
            <TradeShareCard
              dark={dark}
              title={title}
              subtitle={subtitle(adjustedWeights)}
              sides={[
                { heading: `${laneName(a)} gets`, players: sharePlayers(sendsOf(b), adjustedWeights) },
                { heading: `${laneName(b)} gets`, players: sharePlayers(sendsOf(a), adjustedWeights) },
              ]}
              rows={tradeShareRows(sendsOf(b), sendsOf(a), 'averages', data.tradeRanking)}
              mode="averages"
              highlightSide={null}
              adjustedWeights={adjustedWeights}
              weights={weights}
            />
          )
        }
        const { ledgers, sides } = buildMergeLedgers(deal, playerOf, data.teamName, data.tradeRanking, 'averages', weights)
        return (
          <MultiTeamShareCard
            dark={dark}
            title={title}
            subtitle={`${subtitle(adjustedWeights)}${extra ? ` · ${extra}` : ''}`}
            ledgers={ledgers}
            teams={sides.map(s => s.team)}
            viewMode="averages"
            tradeRanking={data.tradeRanking}
            playerValue={adjustedWeights ? data.playerValue : data.equalPlayerValue}
            myTeamId={null}
            adjustedWeights={adjustedWeights}
            weights={weights}
          />
        )
      }}
    />
  )
}

export default TradeMergePage
