import { useState, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router'
import { useMobileRedesign } from '../../mobile/flag'
import type { TimePeriod, CustomDateRange } from '../../types/api'
import { useGetAllPlayersQuery, useGetTeamsListQuery } from '../../store/api/fantasyApi'
import { usePersistedState } from '../../hooks/usePersistedState'
import {
MODES,
DEFAULT_MIN_MIN,
buildChart,
passesFilter,
scoreLists,
STATS, type ChartMode,
type ScatterFilter,
type StatId,
type ScatterThresholds,
type ScatterRow
} from '../../utils/scatterMap'
import {
DEFAULT_PAIRS,
storedPair,
parseFantasyParam,
parseThreshold,
fantasyScopeLabel,
seasonLabel,
fmtDay, type Pair
} from './mapParams'
import { DEFAULT_MIN_GP, buildShotPool, POOL_SIZE, type ShotUnit, type FantasyScope, type ShotScope } from '../../utils/shootingMap'
import type { DragMode } from './chartEngine'
import { useMyTeam } from '../../context/MyTeamContext'
import type { ShootingMapChartRef } from './ShootingMapChart'
import { normalizePlayerName } from '../../utils/playerName'

const LIST_SIZE = 6

/** State of the Player Scatter Map: filters, address, points and the chart behind them. */
export function useShootingMap() {
  const mobile = useMobileRedesign()
  const [period, setPeriod] = useState<TimePeriod>('season')
  const [customRange, setCustomRange] = useState<CustomDateRange | null>(null)
  // Same request as Player Rankings, so the two pages share one cached fetch.
  const { data: playersData, isLoading, isFetching, error } = useGetAllPlayersQuery({
    limit: 1200,
    time_period: period,
    ...(period === 'custom' && customRange ? { start: customRange.start, end: customRange.end } : {}),
  })
  // The analysis on screen and the pair each one last showed, so coming back to one finds it as it was left.
  const [storedMode, setMode] = usePersistedState<ChartMode>('shootingMap.chart', 'shooting')
  const [storedPairs, setPairs] = usePersistedState<Record<ChartMode, Pair>>('shootingMap.pairs', DEFAULT_PAIRS)
  const mode: ChartMode = MODES.some(m => m.id === storedMode) ? storedMode : 'shooting'
  const [cx, cy] = useMemo(() => storedPair(mode, storedPairs), [mode, storedPairs])
  const [unit, setUnitState] = usePersistedState<ShotUnit>('shootingMap.unit', 'pg')
  // Threshold boxes hold what was typed ('' = no floor); they mean nothing on
  // another pair of axes or in another unit, so switching either clears them.
  const [minXText, setMinXText] = useState('')
  const [minYText, setMinYText] = useState('')
  const [filter, setFilter] = useState<ScatterFilter>('all')
  const clearThresholds = () => { setMinXText(''); setMinYText('') }
  /** Show a pair of stats, and remember it for its analysis. */
  const setPair = (x: StatId, y: StatId, m: ChartMode = mode) => {
    setMode(m)
    setPairs({ shooting: storedPair('shooting', storedPairs), minute: storedPair('minute', storedPairs), custom: storedPair('custom', storedPairs), [m]: [x, y] })
    clearThresholds()
    setFilter('all')
  }
  /** Put a stat on one axis; picking the stat the other axis already shows swaps the two. */
  const pickAxis = (axis: 0 | 1, id: StatId) => {
    const mine = axis === 0 ? cx : cy, other = axis === 0 ? cy : cx
    const moved = other === id ? mine : other
    if (axis === 0) setPair(id, moved)
    else setPair(moved, id)
  }
  const setUnit = (u: ShotUnit) => { setUnitState(u); clearThresholds() }
  const [positions, setPositions] = useState<string[]>([])
  const [dragMode, setDragMode] = useState<DragMode>('pan')
  const [minMin, setMinMin] = usePersistedState('shootingMap.minMin', DEFAULT_MIN_MIN)
  const [minGp, setMinGp] = usePersistedState('shootingMap.minGp', DEFAULT_MIN_GP)
  const [searchParams, setSearchParams] = useSearchParams()
  const teamParam = searchParams.get('team')?.toUpperCase() ?? null
  const fantasyParam = parseFantasyParam(searchParams.get('fteam'))
  const { data: fantasyTeams } = useGetTeamsListQuery()
  const { myTeamId, isMyTeam } = useMyTeam()
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const [query, setQuery] = useState('')
  const [searchMiss, setSearchMiss] = useState(false)
  const chartRef = useRef<ShootingMapChartRef>(null)

  const reverseKey = (playersData?.reverse_categories ?? []).join(',')
  const shotPool = useMemo(() => {
    const players = playersData?.players ?? []
    const cats = playersData?.categories?.length ? playersData.categories : undefined
    return buildShotPool(players, cats, new Set(reverseKey ? reverseKey.split(',') : []), minGp)
  }, [playersData?.players, playersData?.categories, reverseKey, minGp])

  const teams = useMemo(
    () => [...new Set(shotPool.eligible.map(p => p.pro_team).filter(t => t && t !== 'FA'))].sort(),
    [shotPool],
  )
  // An unknown ?team= / ?fteam= (typo, old link) falls back to every team.
  const team = teamParam && teams.includes(teamParam) ? teamParam : null
  const fantasy: FantasyScope = typeof fantasyParam === 'number' && fantasyParam !== 0 && fantasyTeams
    && !fantasyTeams.some(t => t.team_id === fantasyParam) ? null : fantasyParam
  const hasMin = cx === 'MIN' || cy === 'MIN'
  // The chart depends on the teams (a picked team adds its players outside the top 200) but not on the positions, which only dim dots.
  const chart = useMemo(
    () => buildChart(shotPool, cx, cy, unit, { nba: team, fantasy }, minMin),
    [shotPool, cx, cy, unit, team, fantasy, minMin],
  )
  const { data, view, meta: M, rule } = chart
  const scope = useMemo<ShotScope>(() => ({ nba: team, fantasy, positions }), [team, fantasy, positions])

  const toggle = (key: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }
  const remove = (key: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      next.delete(key)
      return next
    })
  }
  const focus = (key: string) => {
    setSelected(prev => (prev.has(key) ? prev : new Set(prev).add(key)))
    // Let the selection reach the chart first, then zoom to the player.
    requestAnimationFrame(() => chartRef.current?.focus(key))
    // Stacked layout (phones): the lists sit under the map, so bring it into view.
    if (window.matchMedia?.('(max-width: 900px)').matches) {
      document.querySelector('.sm-chartbox')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
    }
  }

  const setParam = (key: 'team' | 'fteam', value: string) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      if (value) next.set(key, value)
      else next.delete(key)
      return next
    }, { replace: true })
  }

  const minX = parseThreshold(minXText), minY = parseThreshold(minYText)
  const scaleX = M.th1.scale, scaleY = M.th2.scale
  const thresholds = useMemo<ScatterThresholds>(
    () => ({ minX: minX === null ? null : minX * scaleX, minY: minY === null ? null : minY * scaleY }),
    [minX, minY, scaleX, scaleY],
  )
  const chartInput = useMemo(() => ({ rows: data.rows, view, meta: M, filter, scope, thresholds, selected, dragMode }),
    [data, view, M, filter, scope, thresholds, selected, dragMode])
  const viewKey = `${cx}|${cy}|${chart.unit}|${period}|${customRange?.start ?? ''}|${customRange?.end ?? ''}|${team ?? ''}|${fantasy ?? ''}|${minGp}|${hasMin ? minMin : ''}`

  const byKey = useMemo(() => new Map(data.rows.map(d => [d.key, d])), [data])
  const selectedRows = [...selected].map(k => byKey.get(k)).filter((d): d is ScatterRow => d !== undefined)
  const listed = useMemo(() => data.rows.filter(d => passesFilter(d, view, 'all', scope, thresholds)), [data, view, scope, thresholds])
  const { top, bottom } = useMemo(() => scoreLists(listed, LIST_SIZE), [listed])

  const trySearch = (raw: string) => {
    const v = normalizePlayerName(raw.trim())
    if (!v) return
    const rows = data.rows
    const hit = rows.find(d => normalizePlayerName(d.name) === v) ?? rows.find(d => normalizePlayerName(d.name).includes(v))
    if (hit) {
      focus(hit.key)
      setQuery('')
    }
    setSearchMiss(!hit)
  }

  const fantasyName = fantasyScopeLabel(fantasy, fantasyTeams ?? [])
  // "BOS · Roy's Rowdy Team": what the lists and header are narrowed to.
  const scopeLabel = [team, fantasyName].filter(Boolean).join(' · ')
  const categoryCount = playersData?.categories?.length || 8
  const end = playersData?.actual_end
  const start = playersData?.actual_start
  const season = seasonLabel(end)
  const span = period === 'season' ? (end ? `Through ${fmtDay(end)}` : 'Season') : start && end ? `${fmtDay(start)} – ${fmtDay(end)}` : ''

  const scoped = scopeLabel ? ` · ${scopeLabel}` : ''

  // What the page says about the chart on screen.
  const rates = rule.kind === 'rate', custom = rule.kind === 'z'
  const shot = rule.kind === 'shot' ? rule.chart : null
  const scouting = shot?.points ?? false
  const scoredIds = [cx, cy].filter(id => !STATS[id].volume)
  const gamesText = `${minGp} ${minGp === 1 ? 'game' : 'games'}`
  const when = `${season ? ` · NBA ${season}` : ''}${span ? ` · ${span}` : ''}${scoped}`
  const ruleText = rule.kind === 'rate' ? `${rule.stat} per minute (greener = more per minute)`
    : rule.kind === 'shot' ? (scouting ? 'points above or below an average scorer on the same shots' : `${rule.chart.made} above or below average on the player's own attempts`)
    : scoredIds.length === 2 ? 'average of the two z-scores (greener = higher across the two)'
    : scoredIds.length === 1 ? `${scoredIds[0]} only (attempts, minutes and usage are volume, they do not change the color)`
    : 'none (attempts, minutes and usage are volume, so every dot is gray)'
  const subtitle = rule.kind === 'rate'
    ? `${rule.stat} against minutes per game for the ${data.rows.length} players with at least ${minMin} minutes per game and ${gamesText}${when}. Greener means more ${rule.stat} per minute.`
    : rule.kind === 'shot'
      ? `${rule.chart.pct} against ${scouting ? 'points' : 'attempts'} for the top ${POOL_SIZE} fantasy players${when}. ${scouting
        ? 'TS% is not a league category: this is a scouting view of scoring efficiency. Color shows points above or below what an average scorer gets on the same shots.'
        : 'Color shows how many makes above or below the pool average a player adds.'}`
      : `${cx} against ${cy}, per game, for the top ${POOL_SIZE} fantasy players${hasMin ? ` with at least ${minMin} minutes per game` : ''}${when}. ${scoredIds.length === 2
        ? 'Greener means a better average of the two z-scores.'
        : scoredIds.length === 1 ? `Greener means more ${scoredIds[0]}; ${cx === scoredIds[0] ? cy : cx} is volume and does not change the color.`
        : 'Both are volume (how much a player plays, shoots or uses the ball), so the dots have no color.'}`
  const emptyText = hasMin
    ? `No players with at least ${gamesText} and ${minMin} minutes per game in this period.`
    : `No players with at least ${gamesText} in this period yet.`
  const chips: [ScatterFilter, string | null][] = [['all', 'All'], ['x', M.words.chipX], ['y', M.words.chipY], ['both', 'Above avg in both'], ['good', M.words.chipGood]]
  return {
    mobile, period, setPeriod, customRange, setCustomRange, isLoading, isFetching, error, storedPairs, mode, cx, cy,
    unit, minXText, setMinXText, minYText, setMinYText, filter, setFilter, clearThresholds, setPair, pickAxis, setUnit,
    positions, setPositions, setDragMode, minMin, setMinMin, minGp, setMinGp, fantasyTeams, myTeamId, isMyTeam, query,
    setQuery, searchMiss, setSearchMiss, chartRef, teams, team, fantasy, hasMin, data, M, rule, toggle, setParam, minX,
    minY, chartInput, viewKey, selectedRows, top, bottom, trySearch, categoryCount, span, focus, remove, scoped, rates,
    custom, shot, scouting, scoredIds, gamesText, ruleText, subtitle, emptyText, chips,
  }
}
