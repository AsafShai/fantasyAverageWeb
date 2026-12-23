import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import type { LeagueActivity } from '../../types/activity'
import { useMyTeam } from '../../context/MyTeamContext'
import { fantasyTeamOptionLabel } from '../../myTeam/display'
import { formatDay, type StatMode, type TradeOverrides } from '../../utils/leagueActivity'
import { TRADE_DETAIL_ID } from '../../utils/tradeLeaderboard'
import { MyTeamMark } from '../MyTeamMark'
import { PlayerHeadshot } from '../PlayerHeadshot'
import TradeDetail from './TradeDetail'
import { SELECT_CLASS, SideDot } from './shared'
import { teamAbbrev, teamLookup } from './teams'

interface TradesTabProps {
  activity: LeagueActivity
  categories: string[]
  selectedId: string | null
  onSelect: (id: string) => void
  onOpenTree: (tradeId: string, teamId: number) => void
  mode: StatMode
  onModeChange: (m: StatMode) => void
  overrides: TradeOverrides
  onOverridesChange: (o: TradeOverrides) => void
}

const TradesTab = ({
  activity, categories, selectedId, onSelect, onOpenTree, mode, onModeChange, overrides, onOverridesChange,
}: TradesTabProps) => {
  const { isMyTeam } = useMyTeam()
  const teams = useMemo(() => teamLookup(activity.teams), [activity.teams])
  const [teamId, setTeamId] = useState<number | null>(null)

  const list = useMemo(
    () => [...activity.trades].reverse().filter(t => teamId === null || t.sides.some(s => s.team_id === teamId)),
    [activity.trades, teamId],
  )
  const selected = activity.trades.find(t => t.id === selectedId) ?? list[0]
  const detailRef = useRef<HTMLDivElement>(null)
  const { hash } = useLocation()
  const selectedTradeId = selected?.id

  useEffect(() => {
    if (hash !== `#${TRADE_DETAIL_ID}` || !selectedTradeId) return
    const frame = requestAnimationFrame(() => {
      detailRef.current?.focus({ preventScroll: true })
      detailRef.current?.scrollIntoView?.({ block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [hash, selectedTradeId])

  // List and detail stack below lg, so take the reader to the trade they picked.
  const pick = (id: string) => {
    onSelect(id)
    if (window.matchMedia?.('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  if (activity.trades.length === 0) {
    return (
      <div className="rounded-lg bg-white p-6 text-center text-sm text-gray-500 shadow-md dark:bg-gray-800 dark:text-gray-400">
        No trades yet this season. Completed trades show up here with what each side got.
      </div>
    )
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[20rem_1fr]">
      <div className="la-surface min-w-0">
        <div className="flex flex-wrap items-center gap-2 px-3 pt-3 pb-2 text-sm">
          <label className="flex min-w-0 items-center gap-2">
            Team
            <select
              id="trades-team"
              className={`${SELECT_CLASS} min-w-0`}
              value={teamId ?? ''}
              onChange={e => setTeamId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">All teams</option>
              {activity.teams.map(t => (
                <option key={t.team_id} value={t.team_id}>{fantasyTeamOptionLabel(t.name, isMyTeam(t.team_id))}</option>
              ))}
            </select>
          </label>
          <span className="la-meta">{list.length} {list.length === 1 ? 'trade' : 'trades'}</span>
        </div>
        {list.length === 0 && <p className="la-meta px-3 pb-3">No completed trades for this team.</p>}
        <ul className="max-h-[22rem] space-y-2 overflow-y-auto px-3 pt-1 pb-3 lg:max-h-[46rem]">
          {list.map(t => {
            const mine = t.sides.some(s => isMyTeam(s.team_id))
            const current = t.id === selected?.id
            return (
              <li key={t.id} data-mine={mine || undefined}>
                <button
                  type="button"
                  aria-current={current || undefined}
                  onClick={() => pick(t.id)}
                  className="la-trade-pick"
                >
                  <span className="la-meta flex flex-wrap items-center justify-between gap-1">
                    <time dateTime={t.date} className="tabular-nums">{formatDay(t.date)}</time>
                    <span aria-hidden="true">→</span>
                  </span>
                  {t.sides.map((s, i) => (
                    <span key={s.team_id} className="grid gap-1">
                      <span className="text-xs font-semibold">
                        <SideDot side={(i % 2) as 0 | 1} />
                        {teamAbbrev(teams, s.team_id)} received<MyTeamMark teamId={s.team_id} />
                      </span>
                      <span className="flex items-center gap-2 text-sm wrap-anywhere">
                        {!!s.received.length && (
                          <span className="flex shrink-0 -space-x-1.5" aria-hidden="true">
                            {s.received.slice(0, 3).map(p => (
                              <PlayerHeadshot key={p.player_id} playerId={p.player_id > 0 ? p.player_id : undefined} size={24} />
                            ))}
                          </span>
                        )}
                        {s.received.map(p => p.name).join(', ') || 'No players'}
                      </span>
                    </span>
                  ))}
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      {selected && (
        <div id={TRADE_DETAIL_ID} ref={detailRef} tabIndex={-1} className="min-w-0 scroll-mt-24">
          <TradeDetail
            trade={selected}
            trades={activity.trades}
            teams={teams}
            categories={categories}
            seasonOver={activity.season_over}
            mode={mode}
            onModeChange={onModeChange}
            overrides={overrides}
            onOverridesChange={onOverridesChange}
            onSelectTrade={pick}
            onOpenTree={onOpenTree}
          />
        </div>
      )}
    </div>
  )
}

export default TradesTab
