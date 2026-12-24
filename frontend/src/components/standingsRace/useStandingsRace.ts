import { useState, useRef, useEffect, useMemo } from 'react'
import {
TOTAL_METRIC,
statMetricOptionsFor,
metricOptionsFor,
formatStatValue,
statValue,
rankValue,
isPercentCategory,
type Basis,
} from '../../pages/standingsRaceMetrics'
import type { OverTimeSource, TeamTimeSeriesPoint } from '../../types/api'
import { useMobileRedesign } from '../../mobile/flag'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { useGetRankingsOverTimeQuery } from '../../store/api/fantasyApi'
import { liveMoment } from '../../utils/live'
import { liveRaceNote, liveRaceSeries, LIVE_KEY_SUFFIX } from '../../utils/liveTonight'
import { computeBumpRanks, formatDate, measureText, fitLabel } from './raceLabels'

export type ViewMode = 'points' | 'value' | 'rank'

// Basis x view -> the /analytics/over-time source that serves it. League Rank
// is computed client-side from the roto total, so it reads the rankings too.
export const sourceFor = (basis: Basis, view: ViewMode): OverTimeSource => {
  if (view === 'value') return basis === 'avg' ? 'averages' : 'snapshot'
  return basis === 'avg' ? 'rankings_avg' : 'rankings_totals'
}

/** Rankings Over Time: the metric, the picked teams and the lines of the chart. */
export function useStandingsRace() {
  const mobile = useMobileRedesign()
  const [basis, setBasis] = useState<Basis>('avg')
  const [view, setView] = useState<ViewMode>('points')
  const [metric, setMetric] = useState<string>(TOTAL_METRIC)
  const [highlighted, setHighlighted] = useState<Set<number>>(new Set())
  // The Brush's range, tagged with the source it was dragged on: a new source
  // brings new dates, and the Brush itself remounts (key) to the full range.
  const [brush, setBrush] = useState<{ source: OverTimeSource; start: number; end: number } | null>(null)

  // Track the chart's rendered width so we can size the end-label gutter to the real
  // text — full names when they fit, word-boundary truncation when they don't.
  const wrapRef = useRef<HTMLDivElement>(null)
  const [wrapWidth, setWrapWidth] = useState(0)

  useEffect(() => {
    const el = wrapRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(entries => {
      for (const e of entries) setWrapWidth(e.contentRect.width)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const source = sourceFor(basis, view)
  const isValueView = view === 'value'
  // currentData, not data: while a new source loads, data still holds the
  // previous source's payload, which would be charted under the new labels.
  const { currentData: data, error, isFetching } = useLiveQuery(useGetRankingsOverTimeQuery, { source })
  // Tonight's dashed point (plan: "a dashed live point for tonight"), only while
  // tonight is live or final-but-unofficial; ESPN's update replaces it with a stored point.
  const moment = liveMoment(data?.live)
  const livePoints = useMemo(() => (moment && data?.live_points?.length ? data.live_points : []), [moment, data])
  const liveDate = livePoints[0]?.date ?? null
  const raceNote = liveDate ? liveRaceNote(data?.live) : null

  const teams = useMemo(() => {
    if (!data) return []
    const seen = new Map<number, string>()
    data.data.forEach(p => { if (!seen.has(p.team_id)) seen.set(p.team_id, p.team_name) })
    return Array.from(seen.entries()).map(([team_id, team_name]) => ({ team_id, team_name }))
  }, [data])

  const teamIdByName = useMemo(() => new Map(teams.map(t => [t.team_name, t.team_id])), [teams])

  const metricOptions = useMemo(
    () => (isValueView ? statMetricOptionsFor(data?.data, data?.categories) : metricOptionsFor(data?.data)),
    [data, isValueView],
  )

  // A selected category can vanish between payloads (source switch, a league
  // that stops scoring it, Stat Value having no Total). Derived rather than
  // corrected in an effect, so no render ever charts a metric the data doesn't carry.
  const activeMetric = useMemo(() => {
    if (metricOptions.some(m => m.value === metric)) return metric
    if (!isValueView) return TOTAL_METRIC
    return metricOptions.find(m => m.value === 'PTS')?.value ?? metricOptions[0]?.value ?? 'PTS'
  }, [metricOptions, metric, isValueView])

  const lowerIsBetter = isValueView && (data?.reverse_categories ?? []).includes(activeMetric)
  // Season totals only ever grow, so a change arrow there says nothing.
  const showDeltas = !(isValueView && basis === 'totals')

  const formatValue = (v: number) =>
    isValueView
      ? formatStatValue(v, activeMetric, basis)
      : v.toLocaleString(undefined, { maximumFractionDigits: 1 })

  const gpByDateTeam = useMemo(() => {
    const m = new Map<string, number | undefined>()
    data?.data.forEach(p => m.set(`${p.date}|${p.team_id}`, p.gp))
    livePoints.forEach(p => m.set(`${p.date}|${p.team_id}`, p.gp))
    return m
  }, [data, livePoints])

  const chartData = useMemo(() => {
    if (!data) return []
    const byDate = new Map<string, Record<string, number | string>>()
    data.data.concat(livePoints).forEach((p: TeamTimeSeriesPoint) => {
      if (!byDate.has(p.date)) byDate.set(p.date, { date: p.date })
      const entry = byDate.get(p.date)!
      entry[p.team_name] = isValueView ? statValue(p, activeMetric) : rankValue(p, activeMetric)
    })
    let rows = Array.from(byDate.values()).sort((a, b) => String(a.date).localeCompare(String(b.date)))

    if (view === 'rank') {
      rows = rows.map(row => {
        const dateRows = teams
          .map(t => ({ teamId: t.team_id, value: Number(row[t.team_name]) }))
          .filter(r => !Number.isNaN(r.value))
        const ranks = computeBumpRanks(dateRows)
        const out: Record<string, number | string> = { date: row.date }
        teams.forEach(t => {
          const r = ranks.get(t.team_id)
          out[t.team_name] = r ?? NaN
        })
        return out
      })
    }
    return liveRaceSeries(rows, liveDate, teams.map(t => t.team_name))
  }, [data, livePoints, liveDate, activeMetric, view, isValueView, teams])

  // A row's value for a team, stored or tonight's (the live row keeps it under the dashed key).
  const valueOf = (row: Record<string, number | string> | undefined, name: string) =>
    row === undefined ? undefined : (row[name] ?? row[name + LIVE_KEY_SUFFIX])
  const withLiveValues = (row: Record<string, number | string> | undefined) => {
    if (!row || row.date !== liveDate) return row
    const out: Record<string, number | string> = { date: row.date }
    teams.forEach(t => { const v = valueOf(row, t.team_name); if (v !== undefined) out[t.team_name] = v })
    return out
  }
  const liveTick = moment === 'final' ? 'Tonight' : 'Live'
  const tickText = (d: string) => (d === liveDate ? liveTick : formatDate(d))
  // End labels: the value in Stat Value; while tonight is drawn, "<value> (tonight)"
  // on desktop as on the canvas (phones keep the short names, they already truncate).
  const endValueText: ((v: number) => string) | undefined = liveDate && !mobile
    ? v => `${isValueView ? formatStatValue(v, activeMetric, basis) : v.toLocaleString(undefined, { maximumFractionDigits: 1 })} (tonight)`
    : isValueView ? v => formatStatValue(v, activeMetric, basis) : undefined

  const handleBasisChange = (next: Basis) => setBasis(next)

  const handleViewChange = (next: ViewMode) => {
    setView(next)
    if (next === 'rank') setMetric(TOTAL_METRIC)
    // Stat Value has no Total; keep a category the user picked, else start on PTS.
    if (next === 'value' && metric === TOTAL_METRIC) setMetric('PTS')
  }

  const handleMetricChange = (next: string) => {
    setMetric(next)
    if (next !== TOTAL_METRIC && view === 'rank') setView('points')
  }

  const toggleHighlight = (teamId: number) => {
    setHighlighted(prev => {
      const next = new Set(prev)
      if (next.has(teamId)) next.delete(teamId)
      else next.add(teamId)
      return next
    })
  }
  const clearHighlight = () => setHighlighted(new Set())

  const hasHighlight = highlighted.size > 0
  const isOn = (teamId: number) => !hasHighlight || highlighted.has(teamId)

  // The Brush's visible range. Change arrows compare against its first day, and
  // the end-of-line labels anchor to its last day so they don't vanish when the
  // Brush zooms to a range that excludes the final date.
  const lastIdx = chartData.length - 1
  const clampIdx = (i: number) => Math.min(Math.max(i, 0), Math.max(lastIdx, 0))
  const range = brush && brush.source === source ? brush : null
  const startIdx = range ? clampIdx(range.start) : 0
  const endIdx = range ? clampIdx(range.end) : lastIdx
  const startRow = chartData[startIdx] as Record<string, number | string> | undefined
  const endRow = withLiveValues(chartData[endIdx] as Record<string, number | string> | undefined)

  // Reserve enough gutter to show full team names, but keep the plot dominant —
  // especially on phones, where the graph matters more than fitting every full name.
  // The cap is a small share of the width, so on mobile names trim at a word boundary
  // rather than shrinking the chart; on wider screens full names fit comfortably.
  // In Stat Value the label also carries the team's number, which gets room first.
  const { labelGutter, fittedNames } = useMemo(() => {
    const width = wrapWidth || 360
    const lastRow = withLiveValues(chartData[chartData.length - 1])
    const valueWidth = endValueText && lastRow
      ? teams.reduce((max, t) => {
          const v = Number(lastRow[t.team_name])
          return Number.isNaN(v) ? max : Math.max(max, measureText(` ${endValueText(v)}`))
        }, 0)
      : 0
    const longest = teams.reduce((max, t) => Math.max(max, measureText(t.team_name)), 0)
    const maxGutter = Math.min(Math.max(width * 0.22, 76), 200) + valueWidth
    // 8px inner padding on each side of the label text.
    const gutter = Math.round(Math.min(longest + valueWidth + 16, maxGutter))
    const maxTextWidth = Math.max(gutter - 12 - valueWidth, 24)
    const fitted = new Map(teams.map(t => [t.team_name, fitLabel(t.team_name, maxTextWidth)]))
    return { labelGutter: gutter, fittedNames: fitted }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teams, wrapWidth, chartData, isValueView, activeMetric, basis, liveDate, mobile])
  const labelFor = (teamName: string) => fittedNames.get(teamName) ?? teamName

  const basisWord = basis === 'avg' ? 'per-game averages' : 'season totals'
  let caption: string
  if (view === 'rank') caption = `League position by total roto points, ranked on ${basisWord}`
  else if (view === 'points')
    caption = `${activeMetric === TOTAL_METRIC ? 'Total roto points' : `${activeMetric} roto points`}, ranked on ${basisWord}`
  else if (isPercentCategory(activeMetric)) caption = `Season ${activeMetric} as of each day`
  else if (basis === 'avg') caption = `${activeMetric} per game: each team's season average as of each day`
  else caption = `Season total ${activeMetric}, accumulated day by day`
  if (lowerIsBetter) caption += ' (lower is better)'

  const yTickFormatter = (v: number) => {
    if (!isValueView) return String(v)
    if (isPercentCategory(activeMetric)) return formatStatValue(v, activeMetric, basis)
    return v.toLocaleString(undefined, { maximumFractionDigits: 2 })
  }

  // Positive = the team got better: a higher value, or a smaller rank number
  // (and for a reverse-scored category like TO, a lower value).
  const improvement = (from: number, to: number) => (view === 'rank' || lowerIsBetter ? from - to : to - from)
  const formatDelta = (d: number) => (isValueView ? formatStatValue(Math.abs(d), activeMetric, basis) : formatValue(Math.abs(d)))

  return {
    mobile, basis, view, highlighted, setBrush, wrapRef, source, isValueView, data, error, isFetching, moment,
    liveDate, raceNote, teams, teamIdByName, metricOptions, activeMetric, lowerIsBetter, showDeltas, formatValue,
    gpByDateTeam, chartData, tickText, endValueText, handleBasisChange, handleViewChange, handleMetricChange,
    toggleHighlight, clearHighlight, hasHighlight, isOn, startRow, endRow, labelGutter, labelFor, caption,
    yTickFormatter, improvement, formatDelta,
  }
}
