import { ResponsiveContainer, LineChart, CartesianGrid, XAxis, YAxis, Tooltip, Brush, Line } from 'recharts'
import {
TOTAL_METRIC, isPercentCategory,
type Basis
} from './standingsRaceMetrics'
import { LIVE_KEY_SUFFIX } from '../utils/liveTonight'
import { DIM_COLOR, formatDate } from '../components/standingsRace/raceLabels'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import { RACE_COLORS } from '../ui/series.tones'
import { EndLabels } from '../components/standingsRace/EndLabels'
import { Segmented, SelectSheet, Chip, Heading, Tray, Select } from '../ui'
import { useStandingsRace, type ViewMode } from '../components/standingsRace/useStandingsRace'

const BASES: { value: Basis; label: string }[] = [
  { value: 'avg', label: 'Per Game' },
  { value: 'totals', label: 'Season Totals' },
]

const VIEWS: { value: ViewMode; label: string }[] = [
  { value: 'points', label: 'Roto Points' },
  { value: 'value', label: 'Stat Value' },
  { value: 'rank', label: 'League Rank' },
]

const toggleClass = (on: boolean) =>
  `px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-200 whitespace-nowrap ${
    on
      ? 'bg-surface text-link shadow-sm'
      : 'text-ink-4 hover:text-ink-2'
  }`

const GROUP_LABEL = 'text-2xs font-semibold uppercase tracking-wide text-muted'

const StandingsRace = () => {
  const {
    mobile, basis, view, highlighted, setBrush, wrapRef, source, isValueView, data, error, isFetching, moment,
    liveDate, raceNote, teams, teamIdByName, metricOptions, activeMetric, lowerIsBetter, showDeltas, formatValue,
    gpByDateTeam, chartData, tickText, endValueText, handleBasisChange, handleViewChange, handleMetricChange,
    toggleHighlight, clearHighlight, hasHighlight, isOn, startRow, endRow, labelGutter, labelFor, caption,
    yTickFormatter, improvement, formatDelta,
  } = useStandingsRace()

  // The end of every line in words, best first: what the picture shows at a glance.
  const latest = teams
    .map(team => ({ name: team.team_name, value: Number(endRow?.[team.team_name]) }))
    .filter(team => !Number.isNaN(team.value))
    .sort((a, b) => (lowerIsBetter ? a.value - b.value : b.value - a.value))
    .map(team => `${team.name} ${endValueText ? endValueText(team.value) : team.value}`)
  const chartLabel = `Standings race: ${caption}. Latest: ${latest.join(', ')}. The arrow keys go through the dates.`

  const chart = (
    <>
          {isFetching && !data && <LoadingSpinner />}
          {error && <ErrorMessage message={getErrorMessage(error, 'Failed to load standings history')} />}
          {!isFetching && !error && chartData.length === 0 && (
            <p className="text-muted text-sm text-center py-8">No data available yet. Stats accumulate daily.</p>
          )}

          {data && !error && chartData.length > 0 && (
            <>
            <p className="text-sm font-medium text-ink-2 mb-2">{caption}</p>
            <ResponsiveContainer width="100%" height={mobile ? 340 : 420} minHeight={320}>
              <LineChart aria-label={chartLabel} data={chartData} margin={{ top: 4, right: labelGutter, left: -10, bottom: 36 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--trend-grid)" />
                <XAxis
                  dataKey="date"
                  tickFormatter={tickText}
                  tick={liveDate ? (props: { x?: number | string; y?: number | string; payload?: { value?: unknown } }) => (
                    <text
                      x={Number(props.x)}
                      y={Number(props.y) + 12}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight={props.payload?.value === liveDate ? 700 : 400}
                      className={props.payload?.value === liveDate ? 'fill-good-strong' : 'fill-muted'}
                    >
                      {tickText(String(props.payload?.value ?? ''))}
                    </text>
                  ) : { fontSize: 10 }}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tick={{ fontSize: 10 }}
                  width={isValueView && basis === 'totals' ? 55 : 45}
                  domain={view === 'rank' ? [1, 12] : ['auto', 'auto']}
                  reversed={view === 'rank' || lowerIsBetter}
                  allowDecimals={view !== 'rank'}
                  ticks={view === 'rank' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : undefined}
                  tickFormatter={yTickFormatter}
                />
                <Tooltip
                  allowEscapeViewBox={{ x: false, y: true }}
                  position={{ y: 0 }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null
                    const dateLabel = String(label)
                    // Both the solid and the dashed line report the last stored day: one row per team.
                    const seenNames = new Set<string>()
                    payload = payload.filter(e => (seenNames.has(String(e.name)) ? false : (seenNames.add(String(e.name)), true)))
                    const startDate = startRow ? String(startRow.date) : undefined
                    const withDeltas = showDeltas && startDate !== undefined && startDate < dateLabel
                    const sorted = [...payload]
                      .filter(e => typeof e.value === 'number' && !isNaN(e.value as number))
                      .sort((a, b) => (view === 'rank' || lowerIsBetter ? (a.value as number) - (b.value as number) : (b.value as number) - (a.value as number)))
                    return (
                      <div style={{ fontSize: 11, borderRadius: 6, padding: '8px 10px', maxHeight: 240, overflowY: 'auto', minWidth: 190 }}
                           className="border border-line bg-surface text-ink-2">
                        <p style={{ marginBottom: 4, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ fontWeight: 600 }}>{dateLabel === liveDate ? `${formatDate(dateLabel)} · ${moment === 'final' ? 'tonight' : 'live'}` : formatDate(dateLabel)}</span>
                          {withDeltas && <span className="text-muted">vs {formatDate(startDate!)}</span>}
                        </p>
                        {sorted.map(e => {
                          const teamId = teamIdByName.get(String(e.name))
                          const gp = teamId !== undefined ? gpByDateTeam.get(`${dateLabel}|${teamId}`) : undefined
                          const from = startRow ? Number(startRow[String(e.name)]) : NaN
                          const delta = withDeltas && !Number.isNaN(from) ? improvement(from, e.value as number) : NaN
                          const deltaText = formatDelta(delta)
                          const unchanged = Number.isNaN(delta) ? false : Number(deltaText.replace(/[^0-9.]/g, '')) === 0
                          return (
                            <div key={e.name} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                              <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: e.color, flexShrink: 0 }} />
                              <span>{e.name}:</span>
                              <span style={{ fontWeight: 600, marginLeft: 'auto', paddingLeft: 8 }}>
                                {formatValue(e.value as number)}
                              </span>
                              {withDeltas && (
                                <span
                                  style={{ minWidth: 44, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
                                  className={
                                    Number.isNaN(delta) || unchanged
                                      ? 'text-muted'
                                      : delta > 0
                                        ? 'text-success-strong'
                                        : 'text-danger-strong'
                                  }
                                >
                                  {Number.isNaN(delta) ? '' : unchanged ? '0' : `${delta > 0 ? '▲' : '▼'}${deltaText}`}
                                </span>
                              )}
                              {gp !== undefined && gp !== null && <span style={{ color: 'var(--ui-faint)', fontSize: 10 }}>{gp}gp</span>}
                            </div>
                          )
                        })}
                      </div>
                    )
                  }}
                />
                <Brush
                  key={source}
                  dataKey="date"
                  height={28}
                  tickFormatter={tickText}
                  travellerWidth={10}
                  stroke="var(--ui-line-strong)"
                  fill="var(--ui-sunken)"
                  onChange={r => {
                    if (r && r.startIndex !== undefined && r.endIndex !== undefined) {
                      setBrush({ source, start: r.startIndex, end: r.endIndex })
                    }
                  }}
                />
                {teams.map((team, idx) => {
                  const color = RACE_COLORS[idx % RACE_COLORS.length]
                  const on = isOn(team.team_id)
                  return (
                    <Line
                      key={team.team_id}
                      type="monotone"
                      dataKey={team.team_name}
                      stroke={on ? color : DIM_COLOR}
                      strokeWidth={hasHighlight && on ? 3 : 2}
                      strokeOpacity={on ? 0.95 : 0.4}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  )
                })}
                {liveDate && teams.map((team, idx) => {
                  const color = RACE_COLORS[idx % RACE_COLORS.length]
                  const on = isOn(team.team_id)
                  const stroke = on ? color : DIM_COLOR
                  return (
                    <Line
                      key={`${team.team_id}-tonight`}
                      type="linear"
                      name={team.team_name}
                      dataKey={team.team_name + LIVE_KEY_SUFFIX}
                      stroke={stroke}
                      strokeWidth={hasHighlight && on ? 3 : 2}
                      strokeOpacity={on ? 0.95 : 0.4}
                      strokeDasharray="5 4"
                      legendType="none"
                      isAnimationActive={false}
                      activeDot={false}
                      dot={(props: { cx?: number; cy?: number; index?: number; payload?: Record<string, unknown> }) =>
                        props.payload?.date === liveDate && props.cx != null && props.cy != null
                          ? <circle key={`live-dot-${team.team_id}`} data-testid="race-live-point" cx={props.cx} cy={props.cy} r={4.5} fill="var(--ui-surface)" stroke={stroke} strokeWidth={2} />
                          : <g key={`no-dot-${team.team_id}-${props.index}`} />}
                    />
                  )
                })}
                <EndLabels
                  row={endRow}
                  teams={teams}
                  colorForTeam={idx => RACE_COLORS[idx % RACE_COLORS.length]}
                  isOn={isOn}
                  hasHighlight={hasHighlight}
                  labelFor={labelFor}
                  valueText={endValueText}
                  gap={liveDate ? 10 : 6}
                />
              </LineChart>
            </ResponsiveContainer>
            {raceNote && (
              <p data-testid="race-live-note" className="text-xs text-good-strong mt-1">{raceNote}</p>
            )}
            {showDeltas && (
              <p className="text-xs text-muted mt-1">
                ▲/▼ in the tooltip: how much each team improved or slipped since the first day of the selected range.
                {isValueView && isPercentCategory(activeMetric) && ` ${activeMetric} is a season percentage, so Per Game and Season Totals show the same line.`}
              </p>
            )}
            </>
          )}
    </>
  )

  if (mobile) {
    return (
      <div ref={wrapRef} className="mr-race">
        <h2 className="mr-h2">Standings Race</h2>
        <p className="mr-meta" style={{ margin: 0 }}>The season's roto race, one line per team. Tap a team to spotlight it.</p>
        <div className="mr-race-lab">
          <span className="mr-meta">Basis</span>
          <Segmented label="Basis" size="sm" options={BASES} value={basis} onChange={handleBasisChange} />
        </div>
        <div className="mr-race-lab">
          <span className="mr-meta">Show</span>
          <Segmented label="Show" size="sm" options={VIEWS} value={view} onChange={handleViewChange} />
        </div>
        <div className="mr-race-lab">
          <span className="mr-meta">Category</span>
          <SelectSheet
            id="race-category"
            label="Category"
            wide
            // League Rank only charts the total (desktop greys the others out).
            options={view === 'rank' ? metricOptions.filter(m => m.value === TOTAL_METRIC) : metricOptions}
            value={activeMetric}
            onChange={handleMetricChange}
          />
        </div>
        <div className="mr-race-chart">{chart}</div>
        <div className="mr-race-teams" role="group" aria-label="Spotlight teams">
          {teams.map((team, idx) => {
            const on = isOn(team.team_id)
            return (
              <Chip
                key={team.team_id}
                selected={highlighted.has(team.team_id)}
                className={on ? undefined : 'mr-race-off'}
                onClick={() => toggleHighlight(team.team_id)}
              >
                <span className="mr-race-dot" style={{ backgroundColor: on ? RACE_COLORS[idx % RACE_COLORS.length] : DIM_COLOR }} aria-hidden="true" />
                {team.team_name}
              </Chip>
            )
          })}
          {hasHighlight && (
            <Chip onClick={clearHighlight}>✕ Clear</Chip>
          )}
        </div>
        <p className="mr-meta" style={{ margin: 0 }}>Drag the range bar under the chart to zoom into dates.</p>
      </div>
    )
  }

  return (
    <div ref={wrapRef}>
      <Heading className="font-semibold mb-1">Standings Race</Heading>
      <p className="text-ink-4 mb-4 text-sm">
        The season's roto race, one line per team. Click a team to spotlight it.
      </p>

      <div>
          <div className="flex flex-col gap-3 mb-4 sm:flex-row sm:flex-wrap sm:items-end">
            <div className="flex flex-col gap-1">
              <span className={GROUP_LABEL}>Basis</span>
              <Tray className="p-1.5 grid grid-cols-2 gap-1 sm:flex sm:gap-1">
                {BASES.map(b => (
                  <button
                    key={b.value}
                    aria-pressed={basis === b.value}
                    onClick={() => handleBasisChange(b.value)}
                    className={toggleClass(basis === b.value)}
                  >
                    {b.label}
                  </button>
                ))}
              </Tray>
            </div>

            <div className="flex flex-col gap-1">
              <span className={GROUP_LABEL}>Show</span>
              <Tray aria-label="Show" className="p-1.5 grid grid-cols-3 gap-1 sm:flex sm:gap-1">
                {VIEWS.map(v => (
                  <button
                    type="button"
                    key={v.value}
                    aria-pressed={view === v.value}
                    onClick={() => handleViewChange(v.value)}
                    className={toggleClass(view === v.value)}
                  >
                    {v.label}
                  </button>
                ))}
              </Tray>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="standings-race-category" className={GROUP_LABEL}>Category</label>
              <Select
                id="standings-race-category"
                value={activeMetric}
                onChange={e => handleMetricChange(e.target.value)}
                className="px-3 text-xs w-full sm:w-auto"
              >
                {metricOptions.map(m => (
                  <option key={m.value} value={m.value} disabled={view === 'rank' && m.value !== TOTAL_METRIC}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-3 gap-y-1.5 mb-3 overflow-x-auto">
            {teams.map((team, idx) => {
              const color = RACE_COLORS[idx % RACE_COLORS.length]
              const on = isOn(team.team_id)
              return (
                <button
                  key={team.team_id}
                  onClick={() => toggleHighlight(team.team_id)}
                  className="flex items-center gap-1.5 shrink-0"
                >
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: on ? color : DIM_COLOR }}
                  />
                  <span className={`text-xs leading-none whitespace-nowrap ${on ? 'text-ink-2 font-medium' : 'text-faint'}`}>
                    {team.team_name}
                  </span>
                </button>
              )
            })}
            {hasHighlight && (
              <button onClick={clearHighlight} className="text-xs text-danger hover:text-danger-strong font-medium">
                ✕ Clear
              </button>
            )}
          </div>

          {chart}
      </div>
    </div>
  )
}

export default StandingsRace
