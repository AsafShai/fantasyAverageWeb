import React, { useState, useMemo, useRef } from 'react'
import { usePersistedState } from '../hooks/usePersistedState'
import { useGetDraftReportQuery, useGetAllPlayersQuery, useGetLeagueSummaryQuery } from '../store/api/fantasyApi'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import { FF_DRAFT_STEALS_BUSTS } from '../config/featureFlags'
import { orderCategories } from '../utils/statOrder'
import {
  DEFAULT_CATEGORIES,
  effectiveRankingWeights,
  type RankingCategory,
} from '../utils/playerRankings'
import {
  buildScoredPicks,
  buildTeamDiffRanking,
  topSteals,
  topBusts,
  HEAT_MIN_SEASON_MONTHS,
  REPORT_MIN_GP,
  heatColor,
  isHeatReady,
  valueTag,
  type ScoredPick,
  type DraftBadge,
} from '../utils/draftReport'
import { fantasyTeamOptionLabel, leadWithMyTeam } from '../myTeam/display'
import { useMyTeam } from '../context/MyTeamContext'
import { useFollowMyTeamId } from '../hooks/useFollowMyTeam'
import { useMobileRedesign } from '../mobile/flag'
import MobileDraftReport from '../mobile/draft/MobileDraftReport'

type SortCol = 'pick' | 'diff' | 'valueRank'

const BADGE_STYLES: Record<DraftBadge, string> = {
  Steal: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  Solid: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300',
  Fair: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
  Reach: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  Bust: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  INJ: 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
  'Low GP': 'bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  DNP: 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
}

// const GRADE_STYLES: Record<string, string> = {
//   A: 'bg-green-600', B: 'bg-teal-600', C: 'bg-amber-600', D: 'bg-orange-600', F: 'bg-red-600',
// }

const RANKING_WEIGHT_DEFAULT = Object.fromEntries(DEFAULT_CATEGORIES.map(c => [c, 1])) as Record<RankingCategory, number>

export default function DraftReport() {
  // Shared with Player Rankings so a pick's value rank is that page's #.
  const [calcMode, setCalcMode] = usePersistedState<'totals' | 'per_game'>('playerRankings.calcMode', 'per_game')
  const [minGp] = usePersistedState('playerRankings.minGp', 0)
  const [minMin] = usePersistedState('playerRankings.minMin', 0)
  const [weights] = usePersistedState<Record<RankingCategory, number>>('playerRankings.weights', { ...RANKING_WEIGHT_DEFAULT })
  const { data: draftReport, isLoading: draftLoading, error: draftError } = useGetDraftReportQuery()
  // Same pool Player Rankings uses (season, full ESPN universe) — keeps the
  // draft report's value calc consistent with the rest of the app instead of
  // maintaining a separate data source.
  const { data: playersData, isLoading: poolLoading, error: poolError } = useGetAllPlayersQuery({ limit: 1200, time_period: 'season' })
  const { data: summary } = useGetLeagueSummaryQuery()
  const mobileRedesign = useMobileRedesign()
  const showHeat = isHeatReady(summary?.season_start)
  const [sortCol, setSortCol] = useState<SortCol>('pick')
  const [sortAsc, setSortAsc] = useState(true)

  const categories = useMemo(
    () => orderCategories(playersData?.categories?.length ? playersData.categories : DEFAULT_CATEGORIES),
    [playersData?.categories],
  )
  const reverseCategories = useMemo(
    () => new Set(playersData?.reverse_categories ?? []),
    [playersData?.reverse_categories],
  )
  const rankingWeights = useMemo(
    () => effectiveRankingWeights(categories, weights),
    [categories, weights],
  )

  const scoredPicks = useMemo(() => {
    if (!draftReport || !playersData) return []
    return buildScoredPicks(draftReport.picks, playersData.players, calcMode, {
      categories,
      reverseCategories,
      weights: rankingWeights,
      minGp,
      minMin,
    })
  }, [draftReport, playersData, calcMode, categories, reverseCategories, rankingWeights, minGp, minMin])

  // const teamGrades = useMemo(() => buildTeamGrades(scoredPicks), [scoredPicks])
  const [teamDiffTopN, setTeamDiffTopN] = usePersistedState<number | null>('draftReport.teamDiffTopN', null)
  const teamDiffs = useMemo(() => buildTeamDiffRanking(scoredPicks, teamDiffTopN), [scoredPicks, teamDiffTopN])
  const [diffColWidths, setDiffColWidths] = useState<number[]>([48, 190, 100, 90, 110])
  const [expandedTeams, setExpandedTeams] = useState<Set<number>>(new Set())
  const toggleTeam = (id: number) => setExpandedTeams(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const diffDragRef = useRef<{ i: number; startX: number; startW: number } | null>(null)
  const onDiffResizeDown = (i: number) => (e: React.MouseEvent) => {
    e.preventDefault()
    diffDragRef.current = { i, startX: e.clientX, startW: diffColWidths[i] }
    const move = (ev: MouseEvent) => {
      const d = diffDragRef.current
      if (!d) return
      const w = Math.max(40, d.startW + (ev.clientX - d.startX))
      setDiffColWidths(prev => prev.map((x, idx) => (idx === d.i ? w : x)))
    }
    const up = () => {
      diffDragRef.current = null
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }
  const steals = useMemo(() => topSteals(scoredPicks), [scoredPicks])
  const busts = useMemo(() => topBusts(scoredPicks), [scoredPicks])

  const teamColumns = useMemo(() => {
    return [...scoredPicks]
      .filter(p => p.round === 1)
      .sort((a, b) => a.pick - b.pick)
      .map(p => ({ team_id: p.team_id, team_name: p.team_name }))
  }, [scoredPicks])

  const rounds = useMemo(() => [...new Set(scoredPicks.map(p => p.round))].sort((a, b) => a - b), [scoredPicks])

  const gridByRoundTeam = useMemo(() => {
    const map = new Map<string, ScoredPick>()
    for (const p of scoredPicks) map.set(`${p.round}-${p.team_id}`, p)
    return map
  }, [scoredPicks])

  const [teamFilter, setTeamFilter] = useState<number | null>(null)
  const { myTeamId, isMyTeam } = useMyTeam()
  useFollowMyTeamId(teamFilter, setTeamFilter)

  const sortedPicks = useMemo(() => {
    const withFallback = (p: ScoredPick, col: SortCol) => {
      if (col === 'pick') return p.pick
      if (col === 'diff') return p.diff ?? -9999
      return p.valueRank ?? 9999
    }
    const filtered = teamFilter === null ? scoredPicks : scoredPicks.filter(p => p.team_id === teamFilter)
    return [...filtered].sort((a, b) => {
      const av = withFallback(a, sortCol)
      const bv = withFallback(b, sortCol)
      return sortAsc ? av - bv : bv - av
    })
  }, [scoredPicks, sortCol, sortAsc, teamFilter])

  const handleSort = (col: SortCol) => {
    if (col === sortCol) setSortAsc(a => !a)
    else { setSortCol(col); setSortAsc(true) }
  }

  if (draftLoading || poolLoading) return <LoadingSpinner />
  if (draftError || poolError) return <ErrorMessage message={getErrorMessage(draftError ?? poolError, 'Failed to load draft report.')} />

  if (mobileRedesign) {
    return (
      <MobileDraftReport
        calcMode={calcMode}
        onCalcModeChange={setCalcMode}
        showHeat={showHeat}
        teamColumns={teamColumns}
        rounds={rounds}
        gridByRoundTeam={gridByRoundTeam}
        teamDiffs={FF_DRAFT_STEALS_BUSTS ? teamDiffs : []}
        teamDiffTopN={teamDiffTopN}
        onTeamDiffTopNChange={setTeamDiffTopN}
        steals={FF_DRAFT_STEALS_BUSTS ? steals : []}
        busts={FF_DRAFT_STEALS_BUSTS ? busts : []}
        picks={sortedPicks}
        sortCol={sortCol}
        sortAsc={sortAsc}
        onSort={(col, asc) => { setSortCol(col); setSortAsc(asc) }}
        teamFilter={teamFilter}
        onTeamFilterChange={setTeamFilter}
      />
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4">
      <div className="max-w-screen-2xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">📝 Draft Report Card</h1>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-sm">
              {(['totals', 'per_game'] as const).map(m => (
                <button
                  key={m}
                  onClick={() => setCalcMode(m)}
                  className={`px-3 py-1.5 ${calcMode === m ? 'bg-blue-600 text-white' : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}
                >
                  {m === 'totals' ? 'Totals' : 'Per Game'}
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="text-xs text-gray-400 dark:text-gray-500 -mt-4">
          Every pick vs the same season rank as Player Rankings. Diff = pick number − value rank: positive means the player returned more than draft slot price.
        </p>
        <p className="text-[11px] text-gray-400 dark:text-gray-500 -mt-4">
          Same categories, weights, and per-game or totals mode as that page, and players under {REPORT_MIN_GP} GP stay in the rank pool. They show as Low GP and are left out of team draft value. 0 GP stays DNP.
        </p>

        <section>
          <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 mb-2">{showHeat ? 'Draft Board — value heat' : 'Draft Board'}</h2>
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow overflow-auto max-h-[70vh]">
            <table className="text-xs border-collapse">
              <thead className="sticky top-0 z-20 bg-gray-50 dark:bg-gray-900">
                <tr>
                  <th className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 px-2 py-1.5 text-left font-semibold text-gray-500 dark:text-gray-400 border-r border-gray-200 dark:border-gray-700">Rd</th>
                  {teamColumns.map(t => (
                    <th key={t.team_id} className="px-2 py-1.5 text-left font-semibold text-gray-500 dark:text-gray-400 whitespace-nowrap">{t.team_name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rounds.map(round => (
                  <tr key={round} className="border-t border-gray-100 dark:border-gray-700">
                    <td className="sticky left-0 z-10 bg-white dark:bg-gray-800 px-2 py-1.5 font-semibold text-gray-500 dark:text-gray-400 border-r border-gray-200 dark:border-gray-700">{round}</td>
                    {teamColumns.map(t => {
                      const p = gridByRoundTeam.get(`${round}-${t.team_id}`)
                      if (!p) return <td key={t.team_id} className="px-2 py-1.5" />
                      return (
                        <td key={t.team_id} className="px-2 py-1.5 align-top min-w-[110px]" style={showHeat ? { backgroundColor: heatColor(p) } : undefined}>
                          <div className="font-medium text-gray-900 dark:text-gray-100 leading-tight">{p.player_name}</div>
                          <div className="text-[10px] text-gray-500 dark:text-gray-400">{p.pick} → {valueTag(p)}</div>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
            {showHeat
              ? 'Blue = returned above slot · Red = below slot / INJ / Low GP / DNP · Gray = about right.'
              : `Value heat appears after the first ${HEAT_MIN_SEASON_MONTHS} months of the season — too early to judge picks.`}
          </p>
        </section>

        {FF_DRAFT_STEALS_BUSTS && teamDiffs.length > 0 && (
          <section>
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400">Team Draft Value — diff vs slot</h2>
              <label className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                Top picks
                <select
                  aria-label="Top picks per team"
                  value={teamDiffTopN ?? ''}
                  onChange={e => setTeamDiffTopN(e.target.value === '' ? null : Number(e.target.value))}
                  className="border border-gray-300 dark:border-gray-600 rounded px-1.5 py-0.5 text-xs bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200"
                >
                  <option value="">All</option>
                  {rounds.map(r => <option key={r} value={r}>Top {r}</option>)}
                </select>
              </label>
            </div>
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow overflow-auto max-h-[70vh]">
              <table className="text-sm" style={{ tableLayout: 'fixed', width: 'max-content', minWidth: '100%' }}>
                <colgroup>
                  {diffColWidths.map((w, i) => <col key={i} style={{ width: `${w}px` }} />)}
                </colgroup>
                <thead className="sticky top-0 z-20 bg-gray-50 dark:bg-gray-900">
                  <tr className="border-b border-gray-200 dark:border-gray-700">
                    {(['#', 'Team', 'Total Diff', 'Avg Diff', 'Ranked / Picks'] as const).map((label, i) => (
                      <th
                        key={label}
                        title={label === 'Ranked / Picks' ? "How many of the team's draft picks earned a value rank — DNP picks are left out" : undefined}
                        className={`relative px-2 sm:px-3 py-2 text-xs font-semibold text-gray-500 dark:text-gray-400 ${i >= 2 ? 'text-right' : 'text-left'}`}
                      >
                        {label}
                        {i < diffColWidths.length - 1 && (
                          <span
                            onMouseDown={onDiffResizeDown(i)}
                            className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize select-none hover:bg-blue-400/60"
                          />
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {teamDiffs.map((t, i) => {
                    const hasExcluded = t.unranked.length > 0
                    const open = expandedTeams.has(t.team_id)
                    return (
                      <React.Fragment key={t.team_id}>
                        <tr
                          onClick={() => hasExcluded && toggleTeam(t.team_id)}
                          className={`border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50 ${hasExcluded ? 'cursor-pointer' : ''}`}
                        >
                          <td className="px-2 sm:px-3 py-1.5 sm:py-2 text-gray-400 dark:text-gray-500 font-mono text-xs">{i + 1}</td>
                          <td className="px-2 sm:px-3 py-1.5 sm:py-2 font-medium text-gray-900 dark:text-gray-100 truncate">{t.team_name}</td>
                          <td className={`px-2 sm:px-3 py-1.5 sm:py-2 text-right font-mono text-xs ${t.totalDiff >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-red-500 dark:text-red-400'}`}>
                            {t.totalDiff > 0 ? `+${t.totalDiff}` : t.totalDiff}
                          </td>
                          <td className={`px-2 sm:px-3 py-1.5 sm:py-2 text-right font-semibold font-mono ${t.avgDiff >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-red-500 dark:text-red-400'}`}>
                            {t.avgDiff > 0 ? `+${t.avgDiff.toFixed(1)}` : t.avgDiff.toFixed(1)}
                          </td>
                          <td className="px-2 sm:px-3 py-1.5 sm:py-2 text-right text-gray-500 dark:text-gray-400 text-xs font-mono whitespace-nowrap">
                            {t.n}/{t.total}
                            <span className="inline-block w-3 text-left text-amber-500 dark:text-amber-400">{hasExcluded ? (open ? '▾' : '▸') : ''}</span>
                          </td>
                        </tr>
                        {open && (
                          <tr className="bg-gray-50 dark:bg-gray-900/40 border-b border-gray-100 dark:border-gray-700">
                            <td />
                            <td colSpan={4} className="px-2 sm:px-3 py-2">
                              <div className="text-[11px] text-gray-400 dark:text-gray-500 mb-1">Not ranked (excluded from diff):</div>
                              <div className="flex flex-wrap gap-1.5">
                                {t.unranked.map(u => (
                                  <span key={u.pick} className="inline-flex items-center gap-1 text-xs bg-white dark:bg-gray-800 rounded px-1.5 py-0.5 border border-gray-200 dark:border-gray-700">
                                    <span className={`text-[9px] font-bold px-1 py-0.5 rounded ${BADGE_STYLES[u.badge]}`}>{u.badge}</span>
                                    <span className="text-gray-700 dark:text-gray-200">{u.player_name}</span>
                                    <span className="text-gray-400 dark:text-gray-500">#{u.pick} · {u.gp ?? 0}gp</span>
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">Sum / avg of (pick − value rank) over ranked picks{teamDiffTopN ? ` within each team's first ${teamDiffTopN} picks` : ''}. Positive = team's picks returned above draft slot. Rows with ▸ expand to show unranked picks. Drag column edges to resize.</p>
          </section>
        )}

        {FF_DRAFT_STEALS_BUSTS && (steals.length > 0 || busts.length > 0) && (
          <>
            {/* <section>
              <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 mb-2">Team Grades</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {teamGrades.map(t => (
                  <div key={t.team_id} className="bg-white dark:bg-gray-800 rounded-lg shadow p-2.5 flex items-center gap-2">
                    <span className={`w-8 h-8 shrink-0 rounded-md flex items-center justify-center text-white font-extrabold ${GRADE_STYLES[t.grade]}`}>
                      {t.grade}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-gray-900 dark:text-gray-100 truncate">{t.team_name}</div>
                      <div className="text-[11px] text-gray-400 dark:text-gray-500">
                        {(t.ratio * 100).toFixed(0)}% value · {(t.hitRate * 100).toFixed(0)}% hits
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section> */}

            <section className={`grid gap-4 ${steals.length > 0 && busts.length > 0 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
              {steals.length > 0 && (
                <div>
                  <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 mb-2">📈 Biggest Risers</h2>
                  <div className="bg-white dark:bg-gray-800 rounded-lg shadow divide-y divide-gray-100 dark:divide-gray-700">
                    {steals.map(p => (
                      <div key={`${p.pick}`} className="p-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded mr-2 ${BADGE_STYLES[p.badge]}`}>Steal</span>
                          <span className="font-medium text-gray-900 dark:text-gray-100">{p.player_name}</span>
                          <div className="text-[11px] text-gray-400 dark:text-gray-500">pick {p.pick} → value {valueTag(p)} · {p.team_name}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {busts.length > 0 && (
                <div>
                  <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 mb-2">📉 Biggest Fallers</h2>
                  <div className="bg-white dark:bg-gray-800 rounded-lg shadow divide-y divide-gray-100 dark:divide-gray-700">
                    {busts.map(p => (
                      <div key={`${p.pick}`} className="p-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded mr-2 ${BADGE_STYLES[p.badge]}`}>{p.badge}</span>
                          <span className="font-medium text-gray-900 dark:text-gray-100">{p.player_name}</span>
                          <div className="text-[11px] text-gray-400 dark:text-gray-500">pick {p.pick} → value {valueTag(p)} · {p.team_name}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        <section>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400">All Picks</h2>
            <select
              value={teamFilter ?? ''}
              onChange={e => setTeamFilter(e.target.value === '' ? null : Number(e.target.value))}
              className="px-2 py-1 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
            >
              <option value="">All teams</option>
              {leadWithMyTeam(teamColumns, myTeamId).map(t => (
                <option key={t.team_id} value={t.team_id}>{fantasyTeamOptionLabel(t.team_name, isMyTeam(t.team_id))}</option>
              ))}
            </select>
          </div>
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow overflow-auto max-h-[70vh]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-20 bg-gray-50 dark:bg-gray-900">
                <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
                  <SortTh col="pick" label="Pick" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} />
                  <th className="hidden sm:table-cell px-3 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400">Rd</th>
                  <th className="px-1.5 sm:px-3 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700">Player</th>
                  <th className="px-1.5 sm:px-3 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400">Team</th>
                  <th className="px-1.5 sm:px-3 py-2 text-right text-xs font-semibold text-gray-500 dark:text-gray-400">GP</th>
                  <th className="hidden sm:table-cell px-3 py-2 text-right text-xs font-semibold text-gray-500 dark:text-gray-400">MPG</th>
                  <th className="px-1.5 sm:px-3 py-2 text-right text-xs font-semibold text-gray-500 dark:text-gray-400">zTotal</th>
                  <SortTh col="valueRank" label="Value" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} />
                  <SortTh col="diff" label="Diff" sortCol={sortCol} sortAsc={sortAsc} onSort={handleSort} />
                  <th className="px-1.5 sm:px-3 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {sortedPicks.map(p => (
                  <tr key={p.pick} className="group border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50">
                    <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-500 dark:text-gray-400 text-center font-mono text-xs">{p.pick}</td>
                    <td className="hidden sm:table-cell px-3 py-2 text-gray-500 dark:text-gray-400 text-xs">{p.round}</td>
                    <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap text-xs sm:text-sm sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 border-r border-gray-200 dark:border-gray-700">{p.player_name}</td>
                    <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-500 dark:text-gray-400 text-xs whitespace-nowrap">{p.team_name}</td>
                    <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-right text-gray-700 dark:text-gray-300 text-xs sm:text-sm">{p.gp ?? '—'}</td>
                    <td className="hidden sm:table-cell px-3 py-2 text-right text-gray-700 dark:text-gray-300">{p.mpg !== null ? p.mpg.toFixed(1) : '—'}</td>
                    <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-right font-mono text-xs text-gray-700 dark:text-gray-300">{p.totalZ !== null ? p.totalZ.toFixed(2) : '—'}</td>
                    <td className="px-1.5 sm:px-3 py-1.5 sm:py-2 text-right text-xs sm:text-sm text-gray-700 dark:text-gray-300">{valueTag(p)}</td>
                    <td className={`px-1.5 sm:px-3 py-1.5 sm:py-2 text-right text-xs sm:text-sm font-semibold ${p.valueRank !== null && p.diff !== null && p.diff >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-red-500 dark:text-red-400'}`}>
                      {p.valueRank !== null && p.diff !== null ? (p.diff > 0 ? `+${p.diff}` : p.diff) : '—'}
                    </td>
                    <td className="px-1.5 sm:px-3 py-1.5 sm:py-2">
                      <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${BADGE_STYLES[p.badge]}`}>{p.badge}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}

function SortTh({ col, label, sortCol, sortAsc, onSort }: {
  col: SortCol
  label: string
  sortCol: SortCol
  sortAsc: boolean
  onSort: (col: SortCol) => void
}) {
  const active = sortCol === col
  return (
    <th
      onClick={() => onSort(col)}
      tabIndex={0}
      role="button"
      onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onSort(col)}
      aria-sort={active ? (sortAsc ? 'ascending' : 'descending') : 'none'}
      className={`px-1.5 py-2 sm:px-3 text-right text-xs font-semibold cursor-pointer select-none ${active ? 'text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'}`}
    >
      {label}{active ? (sortAsc ? ' ↑' : ' ↓') : ''}
    </th>
  )
}
