import type { RosterOrigin, TeamDossier, TeamSpark, TeamValueTrend } from './teamDossierPayload'
import { placeHeatColor, VALUE_NIGHTS } from './teamDossierPayload'
import { signedDossierZ, trendLegs } from './playerDossierPayload'
import { formatPoints, rotoPlace } from './shareCardFormat'
import { getHeatmapColor } from '../../utils/colorUtils'
import { nbaTeamLogoUrl } from '../../utils/nbaImages'
import './DailyRecapShareCard.css'
import './PlayerDossierShareCard.css'
import './TeamDossierShareCard.css'

function headshot(id: number): string {
  return `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`
}

const ORIGIN_LABEL: Record<RosterOrigin, string> = {
  draft: 'Drafted',
  trade: 'Traded for',
  pickup: 'Picked up from free agency',
}

function OriginDot({ origin }: { origin: RosterOrigin | null }) {
  if (!origin) return null
  return <i className={`tds-dot tds-dot--${origin}`} title={ORIGIN_LABEL[origin]} aria-label={ORIGIN_LABEL[origin]} />
}

/** A small red hospital cross: the player sits in the IR slot. */
function IrMark() {
  return (
    <svg className="tds-ir" viewBox="0 0 16 16" role="img" aria-label="On IR">
      <rect x="0.5" y="0.5" width="15" height="15" rx="3" fill="#ffffff" />
      <path d="M6 2.5h4v3.5h3.5v4H10v3.5H6V10H2.5V6H6z" fill="#ef4444" />
    </svg>
  )
}

function Section({ title, note }: { title: string; note: string }) {
  return (
    <div className="pds-section">
      <h2>{title}</h2>
      <i />
      <span>{note}</span>
    </div>
  )
}

const UP = '#4ade80'
const DOWN = '#ef4444'
const LEG_COLOR = { 1: UP, [-1]: DOWN, 0: '#9ca3af' } as const
/** How far back the chart's change looks: two weeks of standings days. */
const CHANGE_DAYS = 14

/** Roto points on the analytics heatmap: a full score is bold green, none is dark red. */
function pointsHeatColor(points: number, teamCount: number): string {
  const t = teamCount <= 0 ? 0.5 : Math.max(0, Math.min(1, points / teamCount))
  return getHeatmapColor(t, false)
}

function fmtTick(value: number, rankChart: boolean): string {
  return rankChart ? `#${formatPoints(value)}` : formatPoints(value)
}

/** One standings line through the season, drawn like the player poster's
 * charts: an axis over its own range, the league's middle as the baseline
 * (green above it, red below), the line green where it climbs and red where
 * it slips. The rank chart runs with 1st at the top. */
function TeamTrend({ chart, teamCount, categoryCount, wide = false }: { chart: TeamSpark; teamCount: number; categoryCount: number; wide?: boolean }) {
  const values = chart.values
  const w = wide ? 623 : 230
  const h = wide ? 100 : 96
  const pad = 9
  const axis = wide ? 40 : 34
  const last = values.length - 1
  const current = values[last]
  const shown = fmtTick(current, chart.rankChart)
  const color = chart.rankChart
    ? placeHeatColor(Math.max(1, Math.round(current)), teamCount)
    : pointsHeatColor(current / (chart.label === 'Total' ? Math.max(categoryCount, 1) : 1), teamCount)
  const all = [...values, chart.middle]
  const lo = Math.floor(Math.min(...all))
  const hi = Math.max(Math.ceil(Math.max(...all)), lo + 1)
  const span = hi - lo
  const step = (w - axis - pad) / Math.max(last, 1)
  const x = (index: number) => axis + step * index
  // Better is up: more points, or a rank nearer 1st.
  const y = (value: number) => chart.rankChart
    ? pad + ((value - lo) / span) * (h - pad * 2)
    : pad + ((hi - value) / span) * (h - pad * 2)
  const point = (value: number, index: number) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`
  const base = y(chart.middle)
  const line = values.map(point).join(' ')
  const legs = trendLegs(values).map((leg) => ({
    ...leg,
    // Rank counts down toward 1st, so a falling rank number is the climb.
    dir: chart.rankChart && leg.dir !== 0 ? (leg.dir === 1 ? -1 : 1) as 1 | -1 : leg.dir,
  }))
  const back = values[Math.max(0, last - CHANGE_DAYS)]
  const raw = current - back
  const change = chart.rankChart ? -raw : raw
  const moved = last > 0 && Math.abs(raw) >= 0.05
  const ends = [hi, lo].filter((value) => Math.abs(y(value) - base) > 13)
  const id = `tds-clip-${chart.label.replace(/[^a-z0-9]/gi, '')}`
  return (
    <div className="pds-mini">
      <header><b>{chart.label}</b><strong style={{ color }}>{shown}</strong></header>
      <svg viewBox={`0 0 ${w} ${h}`} aria-label={`${chart.label} through the season`}>
        <g className="pds-axis">
          {ends.map((value) => (
            <g key={value}>
              <line x1={axis} x2={w} y1={y(value)} y2={y(value)} stroke="#374151" strokeWidth={1} />
              <text x={axis - 7} y={y(value) + 5} textAnchor="end" fill="#9ca3af" fontSize={14} fontWeight={600}>{fmtTick(value, chart.rankChart)}</text>
            </g>
          ))}
        </g>
        <defs>
          <clipPath id={`${id}-up`}><rect x={0} y={0} width={w} height={base} /></clipPath>
          <clipPath id={`${id}-down`}><rect x={0} y={base} width={w} height={h - base} /></clipPath>
        </defs>
        {last > 0 && (
          <>
            <polygon points={`${x(0)},${base.toFixed(1)} ${line} ${x(last)},${base.toFixed(1)}`} fill={UP} opacity={0.2} clipPath={`url(#${id}-up)`} />
            <polygon points={`${x(0)},${base.toFixed(1)} ${line} ${x(last)},${base.toFixed(1)}`} fill={DOWN} opacity={0.26} clipPath={`url(#${id}-down)`} />
          </>
        )}
        <line x1={axis} x2={w} y1={base} y2={base} stroke="#f3f4f6" strokeWidth={1.5} />
        <text x={axis - 7} y={base + 5} textAnchor="end" fill="#f3f4f6" fontSize={14} fontWeight={700}>{formatPoints(chart.middle)}</text>
        <g fill="none" strokeWidth={values.length > 30 ? 2.2 : 3} strokeLinecap="round" strokeLinejoin="round">
          {legs.map((leg) => (
            <polyline
              key={leg.from}
              points={values.slice(leg.from, leg.to + 1).map((value, index) => point(value, leg.from + index)).join(' ')}
              stroke={LEG_COLOR[leg.dir]}
            />
          ))}
        </g>
        <circle cx={x(last)} cy={y(current)} r={5} fill={legs.length ? LEG_COLOR[legs[legs.length - 1].dir] : '#9ca3af'} stroke="#1a2436" strokeWidth={2} />
      </svg>
      <footer>
        <span>{chart.firstDate} – {chart.lastDate}</span>
        {moved && <em className={change < 0 ? 'pds-down' : 'pds-up'}>{`${change > 0 ? '+' : '−'}${formatPoints(Math.abs(raw))}`}</em>}
      </footer>
    </div>
  )
}

const WARM_COLOR = '#6b7280'

function fmtValue(value: number, percent: boolean): string {
  return percent ? `${value.toFixed(1)}%` : value.toFixed(1)
}

/** The last nights against the team's own season, in a word: a percentage
 * moves the tag at 1.5 points, a counting stat at 5% of its season average. */
function formOf(current: number, season: number | null, percent: boolean): { label: string; tone: 'up' | 'down' | 'flat' } | null {
  if (season == null) return null
  const gap = current - season
  const limit = percent ? 1.5 : Math.abs(season) * 0.05
  if (gap > limit) return { label: '▲ Hot', tone: 'up' }
  if (gap < -limit) return { label: '▼ Cold', tone: 'down' }
  return { label: 'Steady', tone: 'flat' }
}

/** A category, twice over one time axis. On top, what the team produces: its
 * per-game value over the last VALUE_NIGHTS nights (weighted by games), drawn
 * like the player poster against the league's average. Under it, quietly, where
 * that leaves the team in the league: its roto points by day. */
function CategoryTile({ trend, chart, teamCount }: { trend: TeamValueTrend; chart: TeamSpark; teamCount: number }) {
  const w = 292
  const axis = 40
  const right = 8
  const top = 22
  const h = 96
  const pad = 6
  const stripTop = 152
  const stripH = 46
  // One x axis for both: the standings days; a night sits on its own day.
  const days = chart.days.length ? chart.days : trend.days
  const lastDay = Math.max(days.length - 1, 1)
  const xDay = (index: number) => axis + ((w - axis - right) * index) / lastDay
  const dayIndex = new Map(days.map((day, index) => [day, index]))
  const xs = trend.days.map((day, index) => xDay(dayIndex.get(day) ?? (index / Math.max(trend.days.length - 1, 1)) * lastDay))

  const values = trend.values
  const last = values.length - 1
  const warm = Math.min(VALUE_NIGHTS - 1, last)
  const settledValues = values.slice(warm)
  const domain = trend.league == null ? settledValues : [...settledValues, trend.league]
  const rawLo = Math.min(...domain)
  const rawHi = Math.max(...domain)
  const room = Math.max((rawHi - rawLo) * 0.08, trend.percent ? 0.5 : 0.05)
  const lo = rawLo - room
  const hi = rawHi + room
  const y = (value: number) => top + pad + ((hi - Math.max(lo, Math.min(hi, value))) / (hi - lo)) * (h - pad * 2)
  const point = (value: number, index: number) => `${xs[index].toFixed(1)},${y(value).toFixed(1)}`
  const base = trend.league == null ? null : y(trend.league)
  const settled = settledValues.map((value, index) => point(value, warm + index)).join(' ')
  const legs = trendLegs(settledValues).map((leg) => ({ ...leg, from: leg.from + warm, to: leg.to + warm }))
  const ends = [rawHi, rawLo].filter((value) => base == null || Math.abs(y(value) - base) > 16)
  const current = values[last]
  const delta = trend.league == null ? null : current - trend.league
  const id = `tds-val-${trend.cat.replace(/[^a-z0-9]/gi, '')}`
  const form = formOf(current, trend.season, trend.percent)

  // The standing strip: 1 to teamCount in every tile, so strips compare.
  const points = chart.values
  const pLast = points.length - 1
  const sy = (value: number) => stripTop + ((teamCount - value) / Math.max(teamCount - 1, 1)) * stripH
  const strip = points.map((value, index) => `${xDay(index).toFixed(1)},${sy(value).toFixed(1)}`).join(' ')
  const mid = sy(chart.middle)
  const now = points[pLast]
  const back = points[Math.max(0, pLast - CHANGE_DAYS)]
  const change = now - back
  const guide = pLast > CHANGE_DAYS ? xDay(pLast - CHANGE_DAYS) : null
  const heat = pointsHeatColor(now, teamCount)
  return (
    <div className="pds-mini tds-cat">
      <header>
        <b>{trend.cat}{form && <i className={`tds-form tds-form--${form.tone}`}>{form.label}</i>}</b>
        <strong style={{ color: heat }}>{fmtValue(current, trend.percent)}</strong>
      </header>
      <svg viewBox={`0 0 ${w} 200`} aria-label={`${trend.cat}: per-game value and roto points through the season`}>
        <text x={axis} y={12} fill="#9ca3af" fontSize={15} fontWeight={600} letterSpacing={1.2}>STAT TREND</text>
        {ends.map((value) => (
          <g key={value}>
            <line x1={axis} x2={w} y1={y(value)} y2={y(value)} stroke="#374151" strokeWidth={1} />
            <text x={axis - 6} y={y(value) + 5} textAnchor="end" fill="#9ca3af" fontSize={15} fontWeight={600}>{value.toFixed(trend.percent || rawHi < 10 ? 1 : 0)}</text>
          </g>
        ))}
        {guide != null && <line x1={guide} x2={guide} y1={top} y2={stripTop + stripH} stroke="#4b5563" strokeWidth={1} strokeDasharray="2 4" />}
        {base != null && trend.league != null && (
          <>
            <defs>
              <clipPath id={`${id}-up`}><rect x={0} y={top} width={w} height={Math.max(base - top, 0)} /></clipPath>
              <clipPath id={`${id}-down`}><rect x={0} y={base} width={w} height={Math.max(top + h - base, 0)} /></clipPath>
            </defs>
            {warm < last && (
              <>
                <polygon points={`${xs[warm].toFixed(1)},${base.toFixed(1)} ${settled} ${xs[last].toFixed(1)},${base.toFixed(1)}`} fill={UP} opacity={0.2} clipPath={`url(#${id}-up)`} />
                <polygon points={`${xs[warm].toFixed(1)},${base.toFixed(1)} ${settled} ${xs[last].toFixed(1)},${base.toFixed(1)}`} fill={DOWN} opacity={0.26} clipPath={`url(#${id}-down)`} />
              </>
            )}
            <line x1={axis} x2={w} y1={base} y2={base} stroke="#f3f4f6" strokeWidth={1.5} />
            <text x={axis - 6} y={base + 5} textAnchor="end" fill="#f3f4f6" fontSize={15} fontWeight={700}>{trend.league.toFixed(1)}</text>
          </>
        )}
        <g fill="none" strokeWidth={values.length > 30 ? 2.4 : 3} strokeLinecap="round" strokeLinejoin="round">
          {warm > 0 && <polyline points={values.slice(0, warm + 1).map(point).join(' ')} stroke={WARM_COLOR} strokeWidth={1.5} />}
          {legs.map((leg) => (
            <polyline
              key={leg.from}
              points={values.slice(leg.from, leg.to + 1).map((value, index) => point(value, leg.from + index)).join(' ')}
              stroke={LEG_COLOR[leg.dir]}
            />
          ))}
        </g>
        <circle cx={xs[last]} cy={y(current)} r={5} fill={legs.length ? LEG_COLOR[legs[legs.length - 1].dir] : WARM_COLOR} stroke="#1a2436" strokeWidth={2} />

        <text x={axis} y={144} fill="#9ca3af" fontSize={15} fontWeight={600} letterSpacing={1.2}>
          ROTO PTS <tspan fill="#f3f4f6" fontWeight={700}>{formatPoints(now)}</tspan>
        </text>
        {Math.abs(change) >= 0.05 && (
          <text x={w} y={144} textAnchor="end" fill={change > 0 ? UP : DOWN} fontSize={17} fontWeight={700}>{`${change > 0 ? '+' : '−'}${formatPoints(Math.abs(change))}`}</text>
        )}
        <text x={axis - 6} y={stripTop + 6} textAnchor="end" fill="#9ca3af" fontSize={15} fontWeight={600}>{teamCount}</text>
        <text x={axis - 6} y={stripTop + stripH + 4} textAnchor="end" fill="#9ca3af" fontSize={15} fontWeight={600}>1</text>
        <line x1={axis} x2={w} y1={mid} y2={mid} stroke="#4b5563" strokeWidth={1} strokeDasharray="3 4" />
        {pLast > 0 && <polygon points={`${xDay(0).toFixed(1)},${mid.toFixed(1)} ${strip} ${xDay(pLast).toFixed(1)},${mid.toFixed(1)}`} fill="#9ca3af" opacity={0.12} />}
        <polyline points={strip} fill="none" stroke="#cbd5e1" strokeWidth={2} strokeLinejoin="round" />
        <circle cx={xDay(pLast)} cy={sy(now)} r={4} fill={heat} stroke="#1a2436" strokeWidth={1.5} />
      </svg>
      <footer>
        <span>
          {trend.season != null && <>Season <b>{fmtValue(trend.season, trend.percent)}</b> · </>}
          {trend.league == null ? 'No league average' : `League ${fmtValue(trend.league, trend.percent)}`}
        </span>
        {delta != null && Math.abs(delta) >= 0.05 && <em className={delta < 0 ? 'pds-down' : 'pds-up'}>{signedDossierZ(delta, 1)}</em>}
      </footer>
    </div>
  )
}

export function TeamDossierShareCard({ dossier, fontCss }: { dark: boolean; dossier: TeamDossier; fontCss?: string }) {
  const charts = dossier.charts.filter((chart) => chart.values.length > 0)
  const nameSize = dossier.name.length > 24 ? 52 : dossier.name.length > 16 ? 64 : 80
  return (
    <div className="share-card share-card--recap share-card--player share-card--team">
      {fontCss && <style>{fontCss}</style>}
      <header className="pds-mast">
        <div className="pds-id">
          <div className="pds-kicker">Fantasy League · Team Report</div>
          <div className="pds-title tds-name-line" style={{ fontSize: nameSize }}>
            {dossier.nameLead}
            {dossier.nameTail ? <span> {dossier.nameTail}</span> : null}
          </div>
          <div className="pds-meta">
            <span>Season averages standings</span>
            {dossier.liveLabel ? <b>{dossier.liveLabel}</b> : null}
          </div>
        </div>
        <div className="tds-asof">Through {dossier.through ?? dossier.asOf}</div>
      </header>
      <div className="drc-hazard" aria-hidden="true" />

      <section className="pds-hero">
        <div className="pds-hero-rank">
          <small>Averages rank</small>
          <div className="pds-figure">
            <strong>{dossier.heroRank}</strong>
            <div className="pds-units"><span>{dossier.heroOf}</span></div>
          </div>
        </div>
        <div className="pds-hero-z">
          <small>Roto points</small>
          <div className="pds-figure">
            <strong>{dossier.heroPoints}</strong>
            <div className="pds-units"><span>{dossier.heroPointsOf}</span></div>
          </div>
        </div>
        <div className="pds-hero-gp">
          <small>Games</small>
          <div className="pds-figure">
            <strong>{dossier.heroGp}</strong>
            <div className="pds-units"><span>GP</span></div>
          </div>
        </div>
      </section>

      <div className="tds-moves" data-testid="team-moves">
        <div><b>{dossier.trades}</b><span>Trades</span></div>
        <div><b>{dossier.adds}</b><span>Adds</span></div>
        <div><b>{dossier.drops}</b><span>Drops</span></div>
      </div>

      {dossier.current.length > 0 && (
        <>
          <Section title="Categories" note={`Per-game average · roto points of ${dossier.teamCount} · color follows the league place`} />
          <div className="tds-places" data-testid="team-places">
            {dossier.current.map((row) => {
              const color = row.points == null ? undefined : placeHeatColor(rotoPlace(row.points, dossier.teamCount), dossier.teamCount)
              return (
                <div key={row.cat} className="tds-place" style={color ? { borderTopColor: color } : undefined}>
                  <b>{row.cat}</b>
                  <strong style={color ? { color } : undefined}>{row.points == null ? '—' : formatPoints(row.points)}</strong>
                  <span>{row.value ?? '—'}</span>
                </div>
              )
            })}
          </div>
        </>
      )}

      {dossier.roster.length > 0 && (
        <>
          <Section title="Roster" note="Season rank and z among all players" />
          <div className="pds-legend" data-testid="team-roster-legend">
            <span><i className="tds-dot tds-dot--draft" />Drafted</span>
            <span><i className="tds-dot tds-dot--trade" />Traded for</span>
            <span><i className="tds-dot tds-dot--pickup" />Free agent pickup</span>
          </div>
          <div
            className="tds-roster"
            data-testid="team-roster"
            style={{ gridTemplateRows: `repeat(${Math.min(4, dossier.roster.length)}, auto)` }}
          >
            {dossier.roster.map((player) => (
              <div key={`${player.playerId ?? player.name}`} className="tds-player">
                <span className="tds-rank">
                  {player.rank == null ? '—' : `#${player.rank}`}
                  <i>{player.z == null ? '' : signedDossierZ(player.z)}</i>
                </span>
                <span className="tds-shot-box">
                  {player.playerId != null
                    ? <img className="tds-shot" src={headshot(player.playerId)} alt="" />
                    : <span className="tds-shot" />}
                </span>
                <span>
                  <span className="tds-name">
                    <span className={`tds-name-text${player.name.length > 20 ? ' tds-name-text--longer' : player.name.length > 16 ? ' tds-name-text--long' : ''}`}>{player.name}</span>
                    <OriginDot origin={player.origin} />
                  </span>
                  <span className="tds-pos">
                    {player.nba ? <img className="tds-logo" src={nbaTeamLogoUrl(player.nba, 64)} alt="" /> : null}
                    {player.positions}
                    {player.ir && <span className="tds-ir-tag"><IrMark />IR</span>}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {dossier.slots.length > 0 && (
        <>
          <Section title="Slot usage" note="Games used of the season cap" />
          <div className="tds-slots" data-testid="team-slots" style={{ gridTemplateColumns: `repeat(${dossier.slots.length}, minmax(0, 1fr))` }}>
            {dossier.slots.map((slot) => (
              <div key={slot.slot} className="tds-slot">
                <header>
                  <b>{slot.slot}</b>
                  <span>{slot.used}<em>/{slot.cap}</em></span>
                </header>
                <div className="tds-track">
                  <b style={{ width: `${slot.cap > 0 ? Math.min(100, (slot.used / slot.cap) * 100) : 0}%` }} />
                </div>
                <p>{slot.remaining} left</p>
              </div>
            ))}
          </div>
        </>
      )}

      {charts.length > 0 && (() => {
        const valueOf = new Map(dossier.valueTrends.map((trend) => [trend.cat, trend]))
        const paired = charts.filter((chart) => valueOf.has(chart.label))
        const single = charts.filter((chart) => !valueOf.has(chart.label))
        const range = `${charts[0].firstDate} – ${charts[0].lastDate}`
        return (
          <>
            <Section
              title="Through the season"
              note={paired.length
                ? `${range} · per game over the last ${VALUE_NIGHTS} NBA nights, weighted by games · roto change: last ${CHANGE_DAYS} days`
                : `${range} · roto points by day · rank has 1st at the top · change: last ${CHANGE_DAYS} days`}
            />
            <div className="pds-legend" data-testid="team-charts-legend">
              <span><i className="pds-key pds-key--league" />{paired.length ? 'League average' : 'League middle'}</span>
              <span><i className="pds-key pds-key--up" />Above it</span>
              <span><i className="pds-key pds-key--down" />Below it</span>
              <span><i className="pds-key pds-key--rise" /><i className="pds-key pds-key--fall" />Line: rising, falling</span>
              {paired.length > 0 && <span><i className="pds-key pds-key--warm" />First {VALUE_NIGHTS - 1} nights</span>}
              {paired.length > 0 && <span><i className="pds-key tds-key--strip" />Lower strip: roto points</span>}
              {paired.length > 0 && <span>Hot / Cold: last {VALUE_NIGHTS} nights vs the season</span>}
            </div>
            {paired.length > 0 && (
              <div className="pds-minis tds-cats" data-testid="team-values">
                {paired.map((chart) => <CategoryTile key={chart.label} trend={valueOf.get(chart.label)!} chart={chart} teamCount={dossier.teamCount} />)}
              </div>
            )}
            <div className={`pds-minis${paired.length ? ' tds-wide' : ''}`} data-testid="team-charts">
              {single.map((chart) => <TeamTrend key={chart.label} chart={chart} teamCount={dossier.teamCount} categoryCount={dossier.categories.length} wide={paired.length > 0} />)}
            </div>
          </>
        )
      })()}

      <footer className="drc-foot pds-foot">
        <span>{`/team/${dossier.teamId}`}</span>
      </footer>
    </div>
  )
}

export function TeamDossierLoadingCard({ fontCss }: { dark: boolean; fontCss?: string }) {
  return (
    <div className="share-card share-card--recap share-card--player share-card--team">
      {fontCss && <style>{fontCss}</style>}
      <div className="pds-kicker" style={{ padding: '28px 44px 0' }}>Fantasy League · Team Report</div>
      <div className="drc-loading">Loading team report</div>
    </div>
  )
}
